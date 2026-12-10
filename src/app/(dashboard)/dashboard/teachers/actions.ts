'use server'

import { revalidatePath } from 'next/cache'
import { run, tx, type Queryable } from '@/lib/db'
import { editorAction, type ActionResult } from '@/lib/actions'

type FormData = {
  name: string
  /** Disciplinas que leciona (vínculo usado ao escolher professor). */
  subject_ids?: string[]
  /** Limite de aulas por semana; null = sem limite. */
  max_weekly_lessons?: number | null
}

function revalidate() {
  revalidatePath('/dashboard/teachers')
  revalidatePath('/dashboard/cadastros')
}

/** Deixa o professor vinculado exatamente às disciplinas da lista. */
async function syncSubjects(q: Queryable, tenantId: string, teacherId: string, subjectIds: string[]) {
  await q.query('DELETE FROM teacher_subjects WHERE teacher_id = $1 AND NOT (subject_id = ANY($2::uuid[]))', [teacherId, subjectIds])
  if (subjectIds.length === 0) return
  await q.query(
    `INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
     SELECT $1, $2, s.id FROM subjects s WHERE s.tenant_id = $1 AND s.id = ANY($3::uuid[])
     ON CONFLICT DO NOTHING`,
    [tenantId, teacherId, subjectIds],
  )
}

export async function createTeacher(data: FormData): Promise<ActionResult> {
  return editorAction(async (p) => {
    await tx(p.id, async (q) => {
      const row = await q.one<{ id: string }>(
        'INSERT INTO teachers (tenant_id, name, max_weekly_lessons) VALUES ($1, $2, $3) RETURNING id',
        [p.tenant_id, data.name, data.max_weekly_lessons ?? null],
      )
      await syncSubjects(q, p.tenant_id, row!.id, data.subject_ids ?? [])
    })
    revalidate()
  })
}

export async function updateTeacher(id: string, data: FormData): Promise<ActionResult> {
  return editorAction(async (p) => {
    await tx(p.id, async (q) => {
      const rows = await q.query<{ id: string }>(
        'UPDATE teachers SET name = $1, max_weekly_lessons = $2 WHERE id = $3 AND tenant_id = $4 RETURNING id',
        [data.name, data.max_weekly_lessons ?? null, id, p.tenant_id],
      )
      if (rows.length === 0) throw new Error('Professor não encontrado.')
      if (data.subject_ids) await syncSubjects(q, p.tenant_id, id, data.subject_ids)
    })
    revalidate()
  })
}

export async function toggleTeacherStatus(id: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    const rows = await run(
      p.id,
      'UPDATE teachers SET active = NOT active WHERE id = $1 AND tenant_id = $2 RETURNING id',
      [id, p.tenant_id],
    )
    if (rows.length === 0) return { success: false, error: 'Professor não encontrado.' }
    revalidatePath('/dashboard/teachers')
    revalidatePath('/dashboard/cadastros')
  })
}

/** Vincula o professor à disciplina (ele passa a aparecer ao escolher professor dela). */
export async function linkTeacherSubject(teacherId: string, subjectId: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    await run(
      p.id,
      `INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
       SELECT $1, t.id, s.id FROM teachers t, subjects s
        WHERE t.id = $2 AND s.id = $3 AND t.tenant_id = $1 AND s.tenant_id = $1
       ON CONFLICT DO NOTHING`,
      [p.tenant_id, teacherId, subjectId],
    )
    revalidate()
  })
}

export async function unlinkTeacherSubject(teacherId: string, subjectId: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    await run(p.id, 'DELETE FROM teacher_subjects WHERE tenant_id = $1 AND teacher_id = $2 AND subject_id = $3', [p.tenant_id, teacherId, subjectId])
    revalidate()
  })
}
