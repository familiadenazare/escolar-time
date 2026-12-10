import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireEditor } from '@/lib/auth/api'
import { db, tx } from '@/lib/db'
import { getSelectedYear } from '@/lib/academic-year'
import { badRequest, parseJson, scheduleVigencia } from '@/lib/schedule-edit'

const bodySchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome ao rascunho.').max(200),
  /** Horário de onde copiar as aulas (concluído, do mesmo ano). Ausente = começar do zero. */
  fromScheduleId: z.string().uuid().optional(),
  /** Vigência das grades ao começar do zero: string, null (grades sem vigência) ou ausente (a mais recente). */
  vigencia: z.string().trim().max(50).nullable().optional(),
})

/** Cria um rascunho no Estúdio: vazio ou como cópia de um horário existente. */
export async function POST(request: Request) {
  const auth = await requireEditor()
  if (!auth.ok) return auth.response
  const { user } = auth

  const parsed = bodySchema.safeParse(await parseJson(request))
  if (!parsed.success) return badRequest(parsed.error)
  const { name, fromScheduleId } = parsed.data

  const { year } = await getSelectedYear(user.tenant_id)

  let vigencia: string | null | undefined = parsed.data.vigencia === undefined ? undefined : parsed.data.vigencia || null
  let baselineScheduleId: string | null = null
  let baselineWeight = 0.7
  let academicYear = year

  if (fromScheduleId) {
    const parent = await db.one<{
      id: string
      status: string | null
      academic_year: number | null
      baseline_weight: number
      config_snapshot: Record<string, unknown> | null
    }>(
      `SELECT id, status, academic_year, baseline_weight, config_snapshot
         FROM generated_schedules WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
      [fromScheduleId, user.tenant_id],
    )
    if (!parent) return NextResponse.json({ error: 'Horário de origem não encontrado.' }, { status: 404 })
    if (parent.status !== 'COMPLETED' && parent.status !== 'DRAFT') {
      return NextResponse.json({ error: 'Só é possível partir de um horário concluído ou de outro rascunho.' }, { status: 400 })
    }
    vigencia = await scheduleVigencia(parent)
    baselineScheduleId = (parent.config_snapshot?.baselineScheduleId as string | null | undefined) ?? null
    baselineWeight = parent.baseline_weight
    academicYear = parent.academic_year ?? year
  }

  try {
    const id = await tx(user.id, async (q) => {
      const created = await q.one<{ id: string }>(
        `INSERT INTO generated_schedules
           (tenant_id, name, status, created_by, baseline_weight, academic_year, parent_id, config_snapshot)
         VALUES ($1, $2, 'DRAFT', $3, $4, $5, $6, $7::jsonb)
         RETURNING id`,
        [
          user.tenant_id,
          name,
          user.id,
          baselineWeight,
          academicYear,
          fromScheduleId ?? null,
          JSON.stringify({
            studio: true,
            baselineScheduleId,
            ...(vigencia !== undefined ? { vigencia } : {}),
          }),
        ],
      )
      const newId = created!.id
      if (fromScheduleId) {
        await q.query(
          `INSERT INTO schedule_entries (generated_schedule_id, teaching_assignment_id, day_of_week, time_slot_id, locked)
           SELECT $1, e.teaching_assignment_id, e.day_of_week, e.time_slot_id, e.locked
             FROM schedule_entries e WHERE e.generated_schedule_id = $2`,
          [newId, fromScheduleId],
        )
      }
      return newId
    })
    return NextResponse.json({ id })
  } catch (e) {
    return NextResponse.json({ error: `Erro ao criar o rascunho: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }
}
