import { NextResponse } from 'next/server'
import { requireEditor } from '@/lib/auth/api'
import { db, tx } from '@/lib/db'
import { completeSchedule, validateEditedSchedule } from '@/engine/index'
import { loadOpenDraft } from '@/lib/estudio-api'
import { loadDraftLessons, replaceDraftLessons } from '@/lib/estudio-data'

// O solver tem timeout interno de 40s; folga para carga + otimização.
export const maxDuration = 60

/**
 * Completar automaticamente: o motor mantém as aulas fixadas, tenta manter as demais onde
 * estão e aloca o que falta. O resultado substitui as aulas do rascunho (o navegador guarda
 * o estado anterior para desfazer).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await requireEditor()
  if (!auth.ok) return auth.response
  const { user } = auth

  const loaded = await loadOpenDraft(user.tenant_id, id)
  if (!loaded.ok) return loaded.response
  const { draft } = loaded

  const current = await loadDraftLessons(db, id)
  const fixed = current.filter((l) => l.locked).map((l) => ({ assignmentId: l.assignmentId, day: l.day, slotId: l.slotId }))

  let result
  try {
    result = await completeSchedule(user.tenant_id, {
      draftScheduleId: id,
      fixed,
      vigencia: draft.vigencia,
      academicYear: draft.academic_year ?? undefined,
    })
  } catch (e) {
    return NextResponse.json({ error: `Erro ao completar: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }
  if (result.status === 'INFEASIBLE') {
    return NextResponse.json({ error: result.errors[0] ?? 'Não foi possível completar o horário.', errors: result.errors, warnings: result.warnings }, { status: 422 })
  }

  const fixedKeys = new Set(fixed.map((f) => `${f.assignmentId}:${f.day}:${f.slotId}`))
  const lessons = result.entries.map((e) => ({ ...e, locked: fixedKeys.has(`${e.assignmentId}:${e.day}:${e.slotId}`) }))

  try {
    await tx(user.id, async (q) => {
      await replaceDraftLessons(q, id, lessons)
      await q.query('UPDATE generated_schedules SET updated_at = now() WHERE id = $1', [id])
    })
  } catch (e) {
    return NextResponse.json({ error: `Erro ao gravar: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 })
  }

  const saved = await loadDraftLessons(db, id)
  let validation = null
  try {
    validation = await validateEditedSchedule(
      user.tenant_id,
      saved,
      (draft.config_snapshot?.baselineScheduleId as string | null | undefined) ?? undefined,
      draft.baseline_weight,
      draft.vigencia,
      draft.academic_year ?? undefined
    )
  } catch {
    validation = null
  }

  return NextResponse.json({
    lessons: saved,
    status: result.status,
    warnings: result.warnings,
    unpinned: result.unpinned.length,
    stats: result.stats,
    validation,
    savedAt: new Date().toISOString(),
  })
}
