// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from './index'

const T = '00000000-0000-0000-0000-0000000000d1'
const SQL = fs.readFileSync(path.join(process.cwd(), 'db', 'migrations', '0009_copia_6b_igual_6a_2027.sql'), 'utf8')

beforeAll(() => {
  process.env.DATABASE_URL = 'pglite:memory'
})
afterAll(closeDb)

const one = async (sql: string, p: unknown[]) => (await db.query<{ id: string }>(sql, p))[0]!.id

describe('migração 0009: 6º Ano B (2027) igual ao 6º Ano A', () => {
  it('copia disciplinas, carga, professores e regente; mantém a grade do 6º B; não mexe em 2026', async () => {
    await db.query("INSERT INTO tenants (id, name, slug) VALUES ($1, 'Escola', 'escola-6b')", [T])
    const u = await one("INSERT INTO school_units (tenant_id, name, code) VALUES ($1, 'UNIDADE I', 'U1') RETURNING id", [T])
    const ana = await one("INSERT INTO teachers (tenant_id, name) VALUES ($1, 'Ana') RETURNING id", [T])
    const mat = await one("INSERT INTO subjects (tenant_id, name, code) VALUES ($1, 'Matemática', 'MAT') RETURNING id", [T])
    const art = await one("INSERT INTO subjects (tenant_id, name, code) VALUES ($1, 'Artes', 'ART') RETURNING id", [T])
    const a = await one("INSERT INTO class_groups (tenant_id, school_unit_id, name, year, homeroom_teacher_id) VALUES ($1, $2, '6º Ano A', 2027, $3) RETURNING id", [T, u, ana])
    const b = await one("INSERT INTO class_groups (tenant_id, school_unit_id, name, year) VALUES ($1, $2, '6º Ano B', 2027) RETURNING id", [T, u])
    const b26 = await one("INSERT INTO class_groups (tenant_id, school_unit_id, name, year) VALUES ($1, $2, '6º Ano B', 2026) RETURNING id", [T, u])
    const aMat = await one('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson) VALUES ($1, $2, 5, true) RETURNING id', [a, mat])
    await db.query('INSERT INTO teaching_assignments (class_subject_id, teacher_id) VALUES ($1, $2)', [aMat, ana])
    await db.query('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons) VALUES ($1, $2, 2), ($1, $3, 1)', [b, mat, art])
    await db.query('INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons) VALUES ($1, $2, 1)', [b26, art])
    await db.query("INSERT INTO time_grids (tenant_id, school_unit_id, class_group_id, name, shift, days_of_week, vigencia) VALUES ($1, $2, $3, 'Grade 6º Ano A', 'MORNING', '{1}', '2027/1'), ($1, $2, $4, 'Grade 6º Ano B', 'MORNING', '{1}', '2027/1')", [T, u, a, b])

    await db.query(SQL)

    const rows = await db.query<{ name: string; weekly: number; dbl: boolean; teacher: string | null }>(
      `SELECT s.name, cs.weekly_lessons AS weekly, cs.allow_double_lesson AS dbl, t.name AS teacher
         FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id
         LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id LEFT JOIN teachers t ON t.id = ta.teacher_id
        WHERE cs.class_group_id = $1`,
      [b],
    )
    expect(rows).toEqual([{ name: 'Matemática', weekly: 5, dbl: true, teacher: 'Ana' }])
    expect((await db.one<{ h: string }>('SELECT homeroom_teacher_id AS h FROM class_groups WHERE id = $1', [b]))!.h).toBe(ana)
    expect((await db.query('SELECT 1 FROM time_grids WHERE class_group_id = $1', [b])).length).toBe(1)
    expect((await db.query('SELECT 1 FROM class_subjects WHERE class_group_id = $1', [b26])).length).toBe(1)
  })

  it('sem as turmas, não faz nada e não dá erro', async () => {
    await expect(db.query("DELETE FROM class_groups WHERE name LIKE '6º Ano A'")).resolves.toBeDefined()
    await expect(db.query(SQL)).resolves.toBeDefined()
  })
})
