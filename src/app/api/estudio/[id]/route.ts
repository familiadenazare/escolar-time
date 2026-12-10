import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireEditor } from '@/lib/auth/api'
import { tx } from '@/lib/db'
import { validateEditedSchedule } from '@/engine/index'
import { badRequest, parseJson } from '@/lib/schedule-edit'
import { replaceDraftLessons } from '@/lib/estudio-data'
import { lessonsSchema, loadOpenDraft } from '@/lib/estudio-api'

const bodySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  lessons: lessonsSchema,
})

/**
 * Autosave do Estúdio: regrava as aulas (e o nome) do rascunho e devolve a conferência
 * completa do motor — as regras que dependem do conjunto (máximo por dia, aulas seguidas,
 * aulas agrupadas, nota) o navegador não calcula.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireEditor()
  if (!auth.ok) return auth.response
  const { user } = auth

  const loaded = await loadOpenDraft(user.tenant_id, id)
  if (!loaded.ok) return loaded.response
  const { draft } = loaded

  const parsed = bodySchema.safeParse(await parseJson(request))
  if (!parsed.success) return badRequest(parsed.error)
  const { name, lessons } = parsed.data

  try {
    await tx(user.id, async (q) => {
      await replaceDraftLessons(q, id, lessons)
      await q.query(
        `UPDATE generated_schedules SET name = coalesce($2, name), updated_at = now() WHERE id = $1`,
        [id, name ?? null],
      )
    })
  } catch (e) {
    return NextResponse.json({ error: `Erro ao salvar: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }

  let validation = null
  if (lessons.length > 0) {
    try {
      validation = await validateEditedSchedule(
        user.tenant_id,
        lessons,
        (draft.config_snapshot?.baselineScheduleId as string | null | undefined) ?? undefined,
        draft.baseline_weight,
        draft.vigencia,
        draft.academic_year ?? undefined,
      )
    } catch (e) {
      return NextResponse.json({ savedAt: new Date().toISOString(), validation: null, validationError: e instanceof Error ? e.message : String(e) })
    }
  }
  return NextResponse.json({ savedAt: new Date().toISOString(), validation })
}
