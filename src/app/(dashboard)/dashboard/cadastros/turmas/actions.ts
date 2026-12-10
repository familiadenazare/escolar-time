'use server'

import { revalidatePath } from 'next/cache'
import { db, tx } from '@/lib/db'
import { editorAction, type ActionResult } from '@/lib/actions'
import { copyClassSetup, type CopyClassResult } from '@/lib/copy-class'

const PATHS = ['/dashboard/cadastros', '/dashboard/grids']

function revalidate(classId?: string) {
  for (const p of PATHS) revalidatePath(p)
  if (classId) revalidatePath(`/dashboard/cadastros/turmas/${classId}`)
}

/** Copia a grade (com todos os horários) de outra turma para esta, na mesma vigência. */
export async function copyGridFromClass(sourceGridId: string, targetClassId: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    const src = await db.one<{
      id: string
      school_unit_id: string
      name: string
      shift: string
      start_time: string | null
      days_of_week: number[]
      vigencia: string | null
      src_class: string
    }>(
      `SELECT g.id, g.school_unit_id, g.name, g.shift, g.start_time, g.days_of_week, g.vigencia, cg.name AS src_class
         FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
        WHERE g.id = $1 AND g.tenant_id = $2`,
      [sourceGridId, p.tenant_id],
    )
    if (!src) return { success: false, error: 'Grade de origem não encontrada.' }
    const target = await db.one<{ id: string; name: string; school_unit_id: string }>(
      'SELECT id, name, school_unit_id FROM class_groups WHERE id = $1 AND tenant_id = $2',
      [targetClassId, p.tenant_id],
    )
    if (!target) return { success: false, error: 'Turma não encontrada.' }
    const clash = await db.one<{ id: string }>(
      'SELECT id FROM time_grids WHERE class_group_id = $1 AND active AND vigencia IS NOT DISTINCT FROM $2',
      [targetClassId, src.vigencia],
    )
    if (clash) return { success: false, error: `${target.name} já tem grade ativa na vigência ${src.vigencia ?? 'sem vigência'}.` }

    await tx(p.id, async (q) => {
      const name = src.name.includes(src.src_class) ? src.name.replace(src.src_class, target.name) : `${target.name} — ${src.name}`
      const g = await q.one<{ id: string }>(
        `INSERT INTO time_grids (tenant_id, school_unit_id, class_group_id, name, shift, start_time, days_of_week, vigencia, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7::int[], $8, true) RETURNING id`,
        [p.tenant_id, target.school_unit_id, target.id, name, src.shift, src.start_time, src.days_of_week, src.vigencia],
      )
      await q.query(
        `INSERT INTO time_slots (time_grid_id, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label)
         SELECT $1, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label
           FROM time_slots WHERE time_grid_id = $2`,
        [g!.id, src.id],
      )
    })
    revalidate(targetClassId)
  })
}

/** Preenche a turma com as disciplinas da matriz do segmento que ainda não estão nela. */
export async function applySegmentMatrix(classId: string): Promise<ActionResult & { added?: number }> {
  let added = 0
  const r = await editorAction(async (p) => {
    const rows = await tx(p.id, (q) =>
      q.query<{ id: string }>(
        `INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
         SELECT cg.id, ss.subject_id, ss.weekly_lessons, ss.allow_double_lesson
           FROM class_groups cg JOIN segment_subjects ss ON ss.segment_id = cg.segment_id
          WHERE cg.id = $1 AND cg.tenant_id = $2
            AND NOT EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_group_id = cg.id AND cs.subject_id = ss.subject_id)
         RETURNING id`,
        [classId, p.tenant_id],
      ),
    )
    added = rows.length
    revalidate(classId)
  })
  return r.success ? { ...r, added } : r
}

/** Aula agrupada: disciplinas com a mesma chave (em turmas diferentes) acontecem juntas. */
export async function setGroupKey(classSubjectId: string, groupKey: string | null): Promise<ActionResult> {
  const key = groupKey?.trim().toUpperCase().slice(0, 40) || null
  return editorAction(async (p) => {
    const rows = await tx(p.id, (q) =>
      q.query<{ class_group_id: string }>(
        `UPDATE class_subjects cs SET group_key = $2 FROM class_groups cg
          WHERE cs.id = $1 AND cg.id = cs.class_group_id AND cg.tenant_id = $3 RETURNING cs.class_group_id`,
        [classSubjectId, key, p.tenant_id],
      ),
    )
    revalidate(rows[0]?.class_group_id)
  })
}

/** Copia as disciplinas (com carga e aula dupla) de outra turma; só acrescenta o que falta. */
export async function copySubjectsFromClass(targetClassId: string, sourceClassId: string): Promise<ActionResult & { added?: number }> {
  let added = 0
  const r = await editorAction(async (p) => {
    const rows = await tx(p.id, (q) =>
      q.query<{ id: string }>(
        `INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
         SELECT t.id, cs.subject_id, cs.weekly_lessons, cs.allow_double_lesson
           FROM class_groups t
           JOIN class_groups src ON src.id = $2 AND src.tenant_id = t.tenant_id
           JOIN class_subjects cs ON cs.class_group_id = src.id
          WHERE t.id = $1 AND t.tenant_id = $3
            AND NOT EXISTS (SELECT 1 FROM class_subjects x WHERE x.class_group_id = t.id AND x.subject_id = cs.subject_id)
         RETURNING id`,
        [targetClassId, sourceClassId, p.tenant_id],
      ),
    )
    added = rows.length
    revalidate(targetClassId)
  })
  return r.success ? { ...r, added } : r
}

/** Deixa a turma igual a outra: disciplinas, carga, professores, regente (e a grade, se faltar). */
export async function copyClassFrom(targetClassId: string, sourceClassId: string): Promise<ActionResult & { result?: CopyClassResult }> {
  let result: CopyClassResult | undefined
  const r = await editorAction(async (p) => {
    try {
      result = await tx(p.id, (q) => copyClassSetup(q, p.tenant_id, targetClassId, sourceClassId))
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) }
    }
    revalidate(targetClassId)
  })
  return r.success ? { ...r, result } : r
}
