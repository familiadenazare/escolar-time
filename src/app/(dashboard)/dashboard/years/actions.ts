'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { tx, type Queryable } from '@/lib/db'
import { editorAction, type ActionResult } from '@/lib/actions'
import { getSessionProfile, NOT_LOGGED_IN_ERROR } from '@/lib/auth/session'
import { listAcademicYears, YEAR_COOKIE } from '@/lib/academic-year'
import { pickGrid, type RawTimeGrid } from '@/engine/data-loader'

/** Grava o ano letivo escolhido no menu (qualquer perfil pode trocar o ano que vê). */
export async function selectAcademicYear(year: number): Promise<ActionResult> {
  const profile = await getSessionProfile()
  if (!profile) return { success: false, error: NOT_LOGGED_IN_ERROR }
  const years = await listAcademicYears(profile.tenant_id)
  if (!years.some((y) => y.year === year)) return { success: false, error: 'Ano letivo não encontrado.' }
  const store = await cookies()
  store.set(YEAR_COOKIE, String(year), { path: '/', maxAge: 60 * 60 * 24 * 400, sameSite: 'lax' })
  revalidatePath('/', 'layout')
  return { success: true }
}

// ─── Preparar ano letivo (copiar a estrutura de outro ano) ────────────────────

const prepareSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  /** Ano de onde copiar; null = começar o ano vazio. */
  sourceYear: z.number().int().min(2000).max(2100).nullable(),
  /** Turmas do ano de origem a copiar. */
  classIds: z.array(z.guid()).max(500),
  copySubjects: z.boolean(),
  copyTeachers: z.boolean(),
  copyHomeroom: z.boolean(),
  copyGrids: z.boolean(),
})

export type PrepareYearInput = z.infer<typeof prepareSchema>

export type PrepareYearResult = ActionResult & {
  classes?: number
  skipped?: number
  subjects?: number
  assignments?: number
  grids?: number
}

type SourceClass = {
  id: string
  school_unit_id: string
  name: string
  shift: string | null
  active: boolean
  homeroom_teacher_id: string | null
  homeroom_active: boolean | null
  segment_id: string | null
}

type SourceGrid = RawTimeGrid & {
  name: string
  shift: string | null
  school_unit_id: string
}

/**
 * Vigência da cópia: "2026/2" → "2027/1" (o ano novo começa no 1º semestre);
 * sem vigência continua sem; outro formato fica como está.
 */
function targetVigencia(source: string | null, year: number): string | null {
  if (!source) return null
  return /^\d{4}\/\d+$/.test(source) ? `${year}/1` : source
}

/** Nome da grade copiada: troca a vigência e o ano de origem pelos de destino. */
function targetGridName(name: string, fromVig: string | null, toVig: string | null, fromYear: number, toYear: number) {
  let out = name
  if (fromVig && toVig && fromVig !== toVig) out = out.replace(fromVig, toVig)
  if (out === name) out = out.replace(String(fromYear), String(toYear))
  return out
}

async function copyClass(
  q: Queryable,
  tenantId: string,
  source: SourceClass,
  input: PrepareYearInput,
  counts: Required<Pick<PrepareYearResult, 'subjects' | 'assignments' | 'grids'>>,
) {
  const created = await q.one<{ id: string }>(
    `INSERT INTO class_groups
       (tenant_id, school_unit_id, name, shift, year, active, homeroom_teacher_id, source_class_group_id, segment_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      tenantId,
      source.school_unit_id,
      source.name,
      source.shift,
      input.year,
      source.active,
      // Regente só se ainda estiver ativa.
      input.copyHomeroom && source.homeroom_active ? source.homeroom_teacher_id : null,
      source.id,
      source.segment_id,
    ],
  )
  const newId = created!.id

  if (input.copySubjects) {
    const subjects = await q.query(
      `INSERT INTO class_subjects
         (class_group_id, subject_id, weekly_lessons, allow_double_lesson, max_double_lessons, group_key)
       SELECT $1, cs.subject_id, cs.weekly_lessons, cs.allow_double_lesson, cs.max_double_lessons, cs.group_key
         FROM class_subjects cs
         JOIN subjects s ON s.id = cs.subject_id AND s.active
        WHERE cs.class_group_id = $2
       RETURNING id`,
      [newId, source.id],
    )
    counts.subjects += subjects.length

    if (input.copyTeachers) {
      // Mesma disciplina na turma nova, mesmo professor (se ainda estiver ativo).
      const assignments = await q.query(
        `INSERT INTO teaching_assignments (class_subject_id, teacher_id, notes)
         SELECT ncs.id, ta.teacher_id, ta.notes
           FROM class_subjects ocs
           JOIN teaching_assignments ta ON ta.class_subject_id = ocs.id
           JOIN teachers t              ON t.id = ta.teacher_id AND t.active
           JOIN class_subjects ncs      ON ncs.class_group_id = $1 AND ncs.subject_id = ocs.subject_id
          WHERE ocs.class_group_id = $2
         RETURNING id`,
        [newId, source.id],
      )
      counts.assignments += assignments.length
    }
  }

  if (input.copyGrids && input.sourceYear !== null) {
    // A grade que a turma usa hoje (ativa, da vigência mais recente), com os horários.
    const grids = await q.query<SourceGrid>(
      `SELECT g.id, g.class_group_id, g.name, g.shift, g.school_unit_id, g.start_time, g.days_of_week, g.active,
              g.vigencia,
              coalesce((SELECT json_agg(json_build_object(
                          'id', s.id, 'day_of_week', s.day_of_week, 'slot_order', s.slot_order,
                          'duration_minutes', s.duration_minutes, 'type', s.type,
                          'start_time', s.start_time, 'end_time', s.end_time, 'label', s.label))
                          FROM time_slots s WHERE s.time_grid_id = g.id), '[]') AS time_slots
         FROM time_grids g
        WHERE g.class_group_id = $1`,
      [source.id],
    )
    const grid = pickGrid(grids, undefined) as SourceGrid | null
    if (grid) {
      const vigencia = targetVigencia(grid.vigencia, input.year)
      const newGrid = await q.one<{ id: string }>(
        `INSERT INTO time_grids
           (tenant_id, school_unit_id, class_group_id, name, shift, start_time, days_of_week, vigencia, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7::int[], $8, true)
         RETURNING id`,
        [
          tenantId,
          grid.school_unit_id,
          newId,
          targetGridName(grid.name, grid.vigencia, vigencia, input.sourceYear, input.year),
          grid.shift,
          grid.start_time,
          grid.days_of_week ?? [],
          vigencia,
        ],
      )
      const slots = grid.time_slots ?? []
      if (slots.length > 0) {
        await q.query(
          `INSERT INTO time_slots (time_grid_id, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label)
           SELECT $1, s.day_of_week, s.slot_order, s.duration_minutes, s.start_time, s.end_time, s.type, s.label
             FROM time_slots s WHERE s.time_grid_id = $2`,
          [newGrid!.id, grid.id],
        )
      }
      counts.grids++
    }
  }
}

/**
 * Prepara um ano letivo: cria o ano (em planejamento) e copia as turmas
 * escolhidas do ano de origem, com disciplinas e carga horária, professores
 * atribuídos, regente e grade horária. O ano de origem não é alterado.
 * Turma que já existe no ano de destino (mesma unidade e nome) é pulada, então
 * dá para rodar de novo para acrescentar uma turma esquecida.
 */
export async function prepareAcademicYear(raw: PrepareYearInput): Promise<PrepareYearResult> {
  const parsed = prepareSchema.safeParse(raw)
  if (!parsed.success) return { success: false, error: 'Dados inválidos para preparar o ano.' }
  const input = parsed.data
  if (input.sourceYear === input.year) return { success: false, error: 'Escolha um ano de origem diferente do novo ano.' }

  let classes = 0
  let skipped = 0
  const counts = { subjects: 0, assignments: 0, grids: 0 }

  const result = await editorAction(async (p) => {
    await tx(p.id, async (q) => {
      await q.query(
        `INSERT INTO academic_years (tenant_id, year, status, copied_from)
         VALUES ($1, $2, 'PLANEJAMENTO', $3)
         ON CONFLICT (tenant_id, year)
         DO UPDATE SET copied_from = coalesce(academic_years.copied_from, EXCLUDED.copied_from)`,
        [p.tenant_id, input.year, input.sourceYear],
      )

      if (input.sourceYear === null || input.classIds.length === 0) return

      const sources = await q.query<SourceClass>(
        `SELECT cg.id, cg.school_unit_id, cg.name, cg.shift, cg.active, cg.homeroom_teacher_id, cg.segment_id,
                t.active AS homeroom_active
           FROM class_groups cg
           LEFT JOIN teachers t ON t.id = cg.homeroom_teacher_id
          WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.id = ANY($3::uuid[])
          ORDER BY cg.name`,
        [p.tenant_id, input.sourceYear, input.classIds],
      )
      const existing = await q.query<{ school_unit_id: string; name: string }>(
        'SELECT school_unit_id, name FROM class_groups WHERE tenant_id = $1 AND year = $2',
        [p.tenant_id, input.year],
      )
      const taken = new Set(existing.map((c) => `${c.school_unit_id}|${c.name.trim().toLowerCase()}`))

      for (const source of sources) {
        const key = `${source.school_unit_id}|${source.name.trim().toLowerCase()}`
        if (taken.has(key)) {
          skipped++
          continue
        }
        await copyClass(q, p.tenant_id, source, input, counts)
        taken.add(key)
        classes++
      }
    })

    // A pessoa passa a ver o ano que acabou de preparar.
    const store = await cookies()
    store.set(YEAR_COOKIE, String(input.year), { path: '/', maxAge: 60 * 60 * 24 * 400, sameSite: 'lax' })
    revalidatePath('/', 'layout')
  })

  return result.success ? { ...result, classes, skipped, ...counts } : result
}

// ─── Situação do ano ──────────────────────────────────────────────────────────

const statusSchema = z.enum(['PLANEJAMENTO', 'EM_CURSO', 'ENCERRADO'])

/**
 * Muda a situação do ano. Só um ano fica "em curso" por vez: marcar 2027 como em
 * curso encerra o que estava em curso antes. O ano em curso é o que abre por
 * padrão para todo mundo.
 */
export async function setAcademicYearStatus(year: number, status: string): Promise<ActionResult> {
  const parsed = statusSchema.safeParse(status)
  if (!parsed.success || !Number.isInteger(year)) return { success: false, error: 'Situação inválida.' }

  return editorAction(async (p) => {
    await tx(p.id, async (q) => {
      // Ano que só existia pelas turmas passa a ter a linha própria.
      await q.query(
        `INSERT INTO academic_years (tenant_id, year, status) VALUES ($1, $2, $3)
         ON CONFLICT (tenant_id, year) DO NOTHING`,
        [p.tenant_id, year, parsed.data],
      )
      if (parsed.data === 'EM_CURSO') {
        await q.query(
          `UPDATE academic_years SET status = 'ENCERRADO'
            WHERE tenant_id = $1 AND status = 'EM_CURSO' AND year <> $2`,
          [p.tenant_id, year],
        )
      }
      await q.query('UPDATE academic_years SET status = $3 WHERE tenant_id = $1 AND year = $2', [
        p.tenant_id,
        year,
        parsed.data,
      ])
    })
    revalidatePath('/', 'layout')
  })
}

// ─── Excluir ano (desfazer uma preparação) ────────────────────────────────────

/**
 * Exclui um ano em planejamento com tudo o que foi copiado para ele (turmas,
 * disciplinas, atribuições e grades). Recusa se o ano já tiver horário gerado
 * ou diário verificado: aí já é histórico.
 */
export async function deleteAcademicYear(year: number): Promise<ActionResult> {
  if (!Number.isInteger(year)) return { success: false, error: 'Ano inválido.' }

  return editorAction(
    async (p) => {
      const info = await tx(p.id, async (q) => {
        const row = await q.one<{ status: string; schedules: number; checks: number }>(
          `SELECT a.status,
                  (SELECT count(*) FROM generated_schedules g
                    WHERE g.tenant_id = a.tenant_id AND g.academic_year = a.year)::int AS schedules,
                  (SELECT count(*) FROM diary_checks d
                    WHERE d.tenant_id = a.tenant_id AND d.year = a.year)::int AS checks
             FROM academic_years a WHERE a.tenant_id = $1 AND a.year = $2`,
          [p.tenant_id, year],
        )
        if (!row) return 'Ano letivo não encontrado.'
        if (row.status !== 'PLANEJAMENTO') return 'Só dá para excluir um ano em planejamento.'
        if (row.schedules > 0 || row.checks > 0) {
          return 'Este ano já tem horários gerados ou diários verificados e faz parte do histórico.'
        }
        await q.query('DELETE FROM class_groups WHERE tenant_id = $1 AND year = $2', [p.tenant_id, year])
        await q.query('DELETE FROM academic_years WHERE tenant_id = $1 AND year = $2', [p.tenant_id, year])
        return null
      })
      if (info) return { success: false, error: info }
      revalidatePath('/', 'layout')
    },
    { foreignKey: 'Alguma turma deste ano já é usada em outra parte do sistema (horário ou diário) e não pode ser apagada.' },
  )
}
