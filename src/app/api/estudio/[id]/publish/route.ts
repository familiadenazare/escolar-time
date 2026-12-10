import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireEditor } from '@/lib/auth/api'
import { db, tx } from '@/lib/db'
import { validateEditedSchedule } from '@/engine/index'
import { badRequest, parseJson } from '@/lib/schedule-edit'
import { loadDraftLessons } from '@/lib/estudio-data'
import { loadOpenDraft } from '@/lib/estudio-api'

const bodySchema = z.object({
  /** replace = o horário de origem vai para o histórico de apagados (e este herda o "base"); keep = os dois ficam. */
  mode: z.enum(['replace', 'keep']).default('keep'),
  name: z.string().trim().min(1).max(200).optional(),
})

/**
 * Publica o rascunho: vira um horário concluído. A conferência do motor roda de novo aqui
 * (o navegador não é confiável e os cadastros podem ter mudado): violação obrigatória
 * bloqueia (422).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireEditor()
  if (!auth.ok) return auth.response
  const { user } = auth

  const loaded = await loadOpenDraft(user.tenant_id, id)
  if (!loaded.ok) return loaded.response
  const { draft } = loaded

  const parsed = bodySchema.safeParse((await parseJson(request)) ?? {})
  if (!parsed.success) return badRequest(parsed.error)
  const { mode, name } = parsed.data

  const lessons = await loadDraftLessons(db, id)
  if (lessons.length === 0) return NextResponse.json({ error: 'O rascunho não tem aulas.' }, { status: 400 })

  let result
  try {
    result = await validateEditedSchedule(
      user.tenant_id,
      lessons,
      (draft.config_snapshot?.baselineScheduleId as string | null | undefined) ?? undefined,
      draft.baseline_weight,
      draft.vigencia,
      draft.academic_year ?? undefined,
    )
  } catch (e) {
    return NextResponse.json({ error: `Erro ao conferir: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }
  if (!result.valid) {
    return NextResponse.json(
      { error: 'O horário tem violações obrigatórias e não pode ser publicado.', validation: result },
      { status: 422 },
    )
  }

  const parentId = draft.parent_id && !draft.parent_deleted ? draft.parent_id : null
  try {
    await tx(user.id, async (q) => {
      await q.query(
        `UPDATE generated_schedules
            SET status = 'COMPLETED', name = coalesce($2, name), score = $3, violations = $4::jsonb,
                config_snapshot = coalesce(config_snapshot, '{}'::jsonb) || $5::jsonb
          WHERE id = $1`,
        [
          id,
          name ?? null,
          result.score,
          JSON.stringify(result.softViolations ?? null),
          JSON.stringify({ manualEdit: true, editedFrom: parentId, editMode: mode, publishedAt: new Date().toISOString(), warnings: [] }),
        ],
      )
      if (mode === 'replace' && parentId) {
        const parent = await q.one<{ is_baseline: boolean }>('SELECT is_baseline FROM generated_schedules WHERE id = $1', [parentId])
        if (parent?.is_baseline) {
          await q.query(
            `UPDATE generated_schedules SET is_baseline = false
              WHERE tenant_id = $1 AND is_baseline AND academic_year IS NOT DISTINCT FROM $2`,
            [user.tenant_id, draft.academic_year],
          )
          await q.query('UPDATE generated_schedules SET is_baseline = true WHERE id = $1', [id])
        }
        await q.query(
          `UPDATE generated_schedules
              SET deleted_at = now(), deleted_by = $1, deleted_reason = 'replaced_by_edit', replaced_by = $2, is_baseline = false
            WHERE id = $3 AND tenant_id = $4 AND deleted_at IS NULL`,
          [user.id, id, parentId, user.tenant_id],
        )
      }
    })
  } catch (e) {
    return NextResponse.json({ error: `Erro ao publicar: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }
  return NextResponse.json({ scheduleId: id, score: result.score })
}
