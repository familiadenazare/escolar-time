import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { loadDraft, type DraftInfo } from '@/lib/estudio-data'

export const lessonsSchema = z
  .array(
    z.object({
      assignmentId: z.string().uuid(),
      day: z.number().int().min(0).max(6),
      slotId: z.string().uuid(),
      locked: z.boolean().optional().default(false),
    })
  )
  .max(20000)

/** Rascunho aberto (DRAFT, não apagado) do tenant, ou a resposta de erro. */
export async function loadOpenDraft(
  tenantId: string,
  id: string
): Promise<{ ok: true; draft: DraftInfo } | { ok: false; response: NextResponse }> {
  const draft = await loadDraft(db, tenantId, id)
  if (!draft || draft.deleted_at) {
    return { ok: false, response: NextResponse.json({ error: 'Rascunho não encontrado.' }, { status: 404 }) }
  }
  if (draft.status !== 'DRAFT') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Este horário já foi publicado e não pode mais ser editado aqui.' }, { status: 409 }),
    }
  }
  return { ok: true, draft }
}
