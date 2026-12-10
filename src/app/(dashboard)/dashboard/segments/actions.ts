'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { run, tx } from '@/lib/db'
import { editorAction, type ActionResult } from '@/lib/actions'

const schema = z.object({
  name: z.string().trim().min(2).max(60),
  code: z.string().trim().min(1).max(10).toUpperCase(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  sort_order: z.number().int().min(0).max(999),
})

export type SegmentInput = z.infer<typeof schema>

const MESSAGES = { unique: 'Já existe um segmento com essa sigla.' }

function parse(data: SegmentInput): SegmentInput | null {
  const r = schema.safeParse(data)
  return r.success ? r.data : null
}

export async function createSegment(data: SegmentInput): Promise<ActionResult> {
  const v = parse(data)
  if (!v) return { success: false, error: 'Dados inválidos.' }
  return editorAction(async (p) => {
    await tx(p.id, (q) =>
      q.query(
        'INSERT INTO segments (tenant_id, name, code, color, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [p.tenant_id, v.name, v.code, v.color, v.sort_order],
      ),
    )
    revalidatePath('/dashboard/cadastros')
  }, MESSAGES)
}

export async function updateSegment(id: string, data: SegmentInput): Promise<ActionResult> {
  const v = parse(data)
  if (!v) return { success: false, error: 'Dados inválidos.' }
  return editorAction(async (p) => {
    await tx(p.id, (q) =>
      q.query(
        `UPDATE segments SET name = $1, code = $2, color = $3, sort_order = $4
          WHERE id = $5 AND tenant_id = $6`,
        [v.name, v.code, v.color, v.sort_order, id, p.tenant_id],
      ),
    )
    revalidatePath('/dashboard/cadastros')
  }, MESSAGES)
}

export async function toggleSegmentStatus(id: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    const rows = await tx(p.id, (q) =>
      q.query('UPDATE segments SET active = NOT active WHERE id = $1 AND tenant_id = $2 RETURNING id', [
        id,
        p.tenant_id,
      ]),
    )
    if (rows.length === 0) return { success: false, error: 'Segmento não encontrado.' }
    revalidatePath('/dashboard/cadastros')
  })
}

// ─── Matriz curricular do segmento ───────────────────────────────────────────

function revalidateMatrix(segmentId: string) {
  revalidatePath('/dashboard/cadastros')
  revalidatePath(`/dashboard/cadastros/segmentos/${segmentId}`)
}

export async function upsertSegmentSubject(
  segmentId: string,
  subjectId: string,
  weeklyLessons: number,
  allowDoubleLesson: boolean,
): Promise<ActionResult> {
  if (!Number.isInteger(weeklyLessons) || weeklyLessons < 1 || weeklyLessons > 40) {
    return { success: false, error: 'Informe de 1 a 40 aulas por semana.' }
  }
  return editorAction(async (p) => {
    await run(
      p.id,
      `INSERT INTO segment_subjects (tenant_id, segment_id, subject_id, weekly_lessons, allow_double_lesson, sort_order)
       SELECT $1, s.id, $3, $4, $5, coalesce((SELECT max(sort_order) + 1 FROM segment_subjects WHERE segment_id = s.id), 0)
         FROM segments s WHERE s.id = $2 AND s.tenant_id = $1
       ON CONFLICT (segment_id, subject_id) DO UPDATE
         SET weekly_lessons = EXCLUDED.weekly_lessons, allow_double_lesson = EXCLUDED.allow_double_lesson`,
      [p.tenant_id, segmentId, subjectId, weeklyLessons, allowDoubleLesson],
    )
    revalidateMatrix(segmentId)
  })
}

export async function removeSegmentSubject(id: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    const rows = await run<{ segment_id: string }>(
      p.id,
      'DELETE FROM segment_subjects WHERE id = $1 AND tenant_id = $2 RETURNING segment_id',
      [id, p.tenant_id],
    )
    if (rows[0]) revalidateMatrix(rows[0].segment_id)
  })
}

/** Aplica a matriz a todas as turmas ativas do segmento no ano (só acrescenta o que falta). */
export async function applySegmentMatrixToClasses(segmentId: string, year: number): Promise<ActionResult & { added?: number }> {
  let added = 0
  const r = await editorAction(async (p) => {
    const rows = await run<{ id: string }>(
      p.id,
      `INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
       SELECT cg.id, ss.subject_id, ss.weekly_lessons, ss.allow_double_lesson
         FROM class_groups cg JOIN segment_subjects ss ON ss.segment_id = cg.segment_id
        WHERE cg.segment_id = $1 AND cg.tenant_id = $2 AND cg.year = $3 AND cg.active
          AND NOT EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_group_id = cg.id AND cs.subject_id = ss.subject_id)
       RETURNING id`,
      [segmentId, p.tenant_id, year],
    )
    added = rows.length
    revalidateMatrix(segmentId)
  })
  return r.success ? { ...r, added } : r
}
