'use server'

import { revalidatePath } from 'next/cache'
import { tx } from '@/lib/db'
import { ensureAcademicYear } from '@/lib/academic-year'
import { editorAction, type ActionResult } from '@/lib/actions'

type FormData = {
  school_unit_id: string
  name: string
  shift: 'MORNING' | 'AFTERNOON' | 'EVENING'
  year: number
  /** Segmento; '' = nenhum. */
  segment_id?: string
  /** Professora regente (conduz as rotinas da turma); '' = nenhuma. */
  homeroom_teacher_id?: string
}

export async function createClass(data: FormData): Promise<ActionResult & { id?: string }> {
  let id: string | undefined
  const r = await editorAction(async (p) => {
    await tx(p.id, async (q) => {
      await ensureAcademicYear(q, p.tenant_id, data.year)
      const row = await q.one<{ id: string }>(
        `INSERT INTO class_groups (tenant_id, school_unit_id, name, shift, year, homeroom_teacher_id, segment_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          p.tenant_id,
          data.school_unit_id,
          data.name,
          data.shift,
          data.year,
          data.homeroom_teacher_id || null,
          data.segment_id || null,
        ],
      )
      id = row?.id
    })
    revalidatePath('/dashboard/classes')
    revalidatePath('/dashboard/cadastros')
  })
  return r.success ? { ...r, id } : r
}

export async function updateClass(id: string, data: FormData): Promise<ActionResult> {
  return editorAction(async (p) => {
    await tx(p.id, async (q) => {
      await ensureAcademicYear(q, p.tenant_id, data.year)
      await q.query(
        `UPDATE class_groups
            SET school_unit_id = $1, name = $2, shift = $3, year = $4, homeroom_teacher_id = $5, segment_id = $6
          WHERE id = $7 AND tenant_id = $8`,
        [
          data.school_unit_id,
          data.name,
          data.shift,
          data.year,
          data.homeroom_teacher_id || null,
          data.segment_id || null,
          id,
          p.tenant_id,
        ],
      )
    })
    revalidatePath('/dashboard/classes')
    revalidatePath('/dashboard/cadastros')
  })
}

export async function toggleClassStatus(id: string): Promise<ActionResult> {
  return editorAction(async (p) => {
    const rows = await tx(p.id, (q) =>
      q.query('UPDATE class_groups SET active = NOT active WHERE id = $1 AND tenant_id = $2 RETURNING id', [
        id,
        p.tenant_id,
      ]),
    )
    if (rows.length === 0) return { success: false, error: 'Turma não encontrada.' }
    revalidatePath('/dashboard/classes')
    revalidatePath('/dashboard/cadastros')
  })
}
