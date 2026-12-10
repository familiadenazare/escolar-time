'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { tx } from '@/lib/db'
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
