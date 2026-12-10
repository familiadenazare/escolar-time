// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db, tx } from './db'
import { copyClassSetup } from './copy-class'

const T = '00000000-0000-0000-0000-0000000000c1'

beforeAll(() => {
  process.env.DATABASE_URL = 'pglite:memory'
})
afterAll(closeDb)

async function id(sql: string, params: unknown[]) {
  const [r] = await db.query<{ id: string }>(sql, params)
  return r!.id
}

describe('copyClassSetup', () => {
  it('deixa o 6º B igual ao 6º A: disciplinas, carga, professores, regente e grade', async () => {
    await db.query("INSERT INTO tenants (id, name, slug) VALUES ($1, 'Escola', 'escola-copia')", [T])
    const unit = await id("INSERT INTO school_units (tenant_id, name, code) VALUES ($1, 'U1', 'U1') RETURNING id", [T])
    const ana = await id("INSERT INTO teachers (tenant_id, name) VALUES ($1, 'Ana') RETURNING id", [T])
    const bia = await id("INSERT INTO teachers (tenant_id, name) VALUES ($1, 'Bia') RETURNING id", [T])
    const mat = await id("INSERT INTO subjects (tenant_id, name, code) VALUES ($1, 'Matemática', 'MAT') RETURNING id", [T])
    const por = await id("INSERT INTO subjects (tenant_id, name, code) VALUES ($1, 'Português', 'POR') RETURNING id", [T])
    const art = await id("INSERT INTO subjects (tenant_id, name, code) VALUES ($1, 'Artes', 'ART') RETURNING id", [T])
    const a = await id(
      "INSERT INTO class_groups (tenant_id, school_unit_id, name, year, homeroom_teacher_id) VALUES ($1, $2, '6º Ano A', 2027, $3) RETURNING id",
      [T, unit, ana],
    )
    const b = await id("INSERT INTO class_groups (tenant_id, school_unit_id, name, year) VALUES ($1, $2, '6º Ano B', 2027) RETURNING id", [T, unit])
    // 6º A: Matemática 5 (Ana), Português 4 (Bia); grade com 2 aulas
    const aMat = await id('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons) VALUES ($1, $2, 5) RETURNING id', [a, mat])
    const aPor = await id('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson) VALUES ($1, $2, 4, true) RETURNING id', [a, por])
    await db.query('INSERT INTO teaching_assignments (class_subject_id, teacher_id) VALUES ($1, $2), ($3, $4)', [aMat, ana, aPor, bia])
    const g = await id(
      "INSERT INTO time_grids (tenant_id, school_unit_id, class_group_id, name, shift, days_of_week, vigencia) VALUES ($1, $2, $3, 'Grade 6º Ano A', 'MORNING', '{1}', '2027/1') RETURNING id",
      [T, unit, a],
    )
    await db.query(
      "INSERT INTO time_slots (time_grid_id, day_of_week, slot_order, start_time, end_time, type) VALUES ($1, 1, 1, '07:00', '07:50', 'LESSON'), ($1, 1, 2, '07:50', '08:40', 'LESSON')",
      [g],
    )
    // 6º B: Matemática 3 sem professor e Artes (que o 6º A não tem)
    await db.query('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons) VALUES ($1, $2, 3), ($1, $3, 1)', [b, mat, art])

    const r = await tx(null, (q) => copyClassSetup(q, T, b, a))
    expect(r).toMatchObject({ added: 1, updated: 1, removed: 1, keptInUse: [], teachers: 2, homeroom: true, gridCopied: true })

    const rows = await db.query<{ name: string; weekly: number; dbl: boolean; teacher: string | null }>(
      `SELECT s.name, cs.weekly_lessons AS weekly, cs.allow_double_lesson AS dbl, t.name AS teacher
         FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id
         LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id LEFT JOIN teachers t ON t.id = ta.teacher_id
        WHERE cs.class_group_id = $1 ORDER BY s.name`,
      [b],
    )
    expect(rows).toEqual([
      { name: 'Matemática', weekly: 5, dbl: false, teacher: 'Ana' },
      { name: 'Português', weekly: 4, dbl: true, teacher: 'Bia' },
    ])
    const cls = await db.one<{ homeroom_teacher_id: string }>('SELECT homeroom_teacher_id FROM class_groups WHERE id = $1', [b])
    expect(cls!.homeroom_teacher_id).toBe(ana)
    const grid = await db.one<{ name: string; slots: number }>(
      'SELECT g.name, (SELECT count(*)::int FROM time_slots s WHERE s.time_grid_id = g.id) AS slots FROM time_grids g WHERE g.class_group_id = $1',
      [b],
    )
    expect(grid).toEqual({ name: 'Grade 6º Ano B', slots: 2 })

    // Rodar de novo não muda nada (e não duplica a grade).
    const again = await tx(null, (q) => copyClassSetup(q, T, b, a))
    expect(again).toMatchObject({ added: 0, updated: 0, removed: 0, teachers: 0, homeroom: false, gridCopied: false })
  })
})
