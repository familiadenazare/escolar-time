'use server'

import { revalidatePath } from 'next/cache'
import { run, tx } from '@/lib/db'
import { editorAction, type ActionResult } from '@/lib/actions'

export async function assignTeacher(classSubjectId: string, teacherId: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    await tx(p.id, async (q) => {
      await q.query(
        `INSERT INTO teaching_assignments (class_subject_id, teacher_id)
         SELECT cs.id, $2 FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
          WHERE cs.id = $1 AND cg.tenant_id = $3
         ON CONFLICT (class_subject_id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id`,
        [classSubjectId, teacherId, p.tenant_id],
      )
      // Quem dá a disciplina passa a constar como habilitado nela.
      await q.query(
        `INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
         SELECT cg.tenant_id, $2, cs.subject_id FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
          WHERE cs.id = $1 AND cg.tenant_id = $3
         ON CONFLICT DO NOTHING`,
        [classSubjectId, teacherId, p.tenant_id],
      )
    })
    revalidatePath('/dashboard/assignments')
    revalidatePath('/dashboard/cadastros')
  })
}

export async function removeAssignment(classSubjectId: string): Promise<ActionResult> {
  return editorAction(
    async (p) => {
      await run(
        p.id,
        `DELETE FROM teaching_assignments ta USING class_subjects cs, class_groups cg
          WHERE ta.class_subject_id = $1 AND cs.id = ta.class_subject_id
            AND cg.id = cs.class_group_id AND cg.tenant_id = $2`,
        [classSubjectId, p.tenant_id],
      )
      revalidatePath('/dashboard/assignments')
      revalidatePath('/dashboard/cadastros')
    },
    { foreignKey: 'Esta atribuição é usada em horários gerados e não pode ser removida.' },
  )
}

export async function addSubjectToClass(
  classGroupId: string,
  subjectId: string,
  weeklyLessons: number,
  allowDoubleLesson: boolean
): Promise<ActionResult> {
  return editorAction(
    async (p) => {
      await run(
        p.id,
        `INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
         SELECT cg.id, $2, $3, $4 FROM class_groups cg WHERE cg.id = $1 AND cg.tenant_id = $5`,
        [classGroupId, subjectId, weeklyLessons, allowDoubleLesson, p.tenant_id],
      )
      revalidatePath('/dashboard/assignments')
      revalidatePath('/dashboard/cadastros')
    },
    { unique: 'Esta disciplina já está na turma.' },
  )
}

export async function removeSubjectFromClass(classSubjectId: string): Promise<ActionResult> {
  return editorAction(
    async (p) => {
      await run(
        p.id,
        `DELETE FROM class_subjects cs USING class_groups cg
          WHERE cs.id = $1 AND cg.id = cs.class_group_id AND cg.tenant_id = $2`,
        [classSubjectId, p.tenant_id],
      )
      revalidatePath('/dashboard/assignments')
      revalidatePath('/dashboard/cadastros')
    },
    { foreignKey: 'Esta disciplina é usada em horários gerados e não pode ser removida da turma.' },
  )
}

/** Aulas por semana e aula dupla de uma disciplina da turma. */
export async function updateClassSubject(
  classSubjectId: string,
  weeklyLessons: number,
  allowDoubleLesson: boolean,
): Promise<ActionResult> {
  if (!Number.isInteger(weeklyLessons) || weeklyLessons < 1 || weeklyLessons > 40) {
    return { success: false, error: 'Informe de 1 a 40 aulas por semana.' }
  }
  return editorAction(async (p) => {
    await run(
      p.id,
      `UPDATE class_subjects cs SET weekly_lessons = $2, allow_double_lesson = $3
         FROM class_groups cg
        WHERE cs.id = $1 AND cg.id = cs.class_group_id AND cg.tenant_id = $4`,
      [classSubjectId, weeklyLessons, allowDoubleLesson, p.tenant_id],
    )
    revalidatePath('/dashboard/cadastros')
  })
}

/** Professora regente da turma; null = nenhuma. */
export async function setHomeroomTeacher(classGroupId: string, teacherId: string | null): Promise<ActionResult> {
  return editorAction(async (p) => {
    await run(
      p.id,
      'UPDATE class_groups SET homeroom_teacher_id = $2 WHERE id = $1 AND tenant_id = $3',
      [classGroupId, teacherId, p.tenant_id],
    )
    revalidatePath('/dashboard/cadastros')
  })
}
