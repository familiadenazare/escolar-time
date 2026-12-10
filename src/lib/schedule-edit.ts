import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { db, type Queryable } from '@/lib/db'

export async function parseJson(request: Request): Promise<unknown | undefined> {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}

export function badRequest(error: z.ZodError | string) {
  const message = typeof error === 'string' ? error : (error.issues[0]?.message ?? 'Body inválido.')
  return NextResponse.json({ error: message }, { status: 400 })
}

/**
 * Vigência das grades usadas por um horário. Horários novos a gravam no config_snapshot;
 * nos antigos ela é deduzida pela grade de um dos slots usados. undefined = desconhecida
 * (o motor usa então a vigência mais recente de cada turma).
 */
export async function scheduleVigencia(schedule: {
  id: string
  config_snapshot: Record<string, unknown> | null
}): Promise<string | null | undefined> {
  const snap = schedule.config_snapshot
  if (snap && 'vigencia' in snap) return (snap.vigencia as string | null) ?? null

  const grid = await db.one<{ vigencia: string | null }>(
    `SELECT g.vigencia
       FROM schedule_entries e
       JOIN time_slots ts ON ts.id = e.time_slot_id
       JOIN time_grids g ON g.id = ts.time_grid_id
      WHERE e.generated_schedule_id = $1
      LIMIT 1`,
    [schedule.id],
  )
  return grid ? (grid.vigencia ?? null) : undefined
}

/** Grava as aulas de um horário (milhares de linhas: arrays em vez de um VALUES gigante). */
export async function insertScheduleEntries(
  q: Queryable,
  scheduleId: string,
  entries: { assignmentId: string; day: number; slotId: string }[],
) {
  if (entries.length === 0) return
  await q.query(
    `INSERT INTO schedule_entries (generated_schedule_id, teaching_assignment_id, day_of_week, time_slot_id, locked)
     SELECT $1, a, d, s, false FROM unnest($2::uuid[], $3::int[], $4::uuid[]) AS t(a, d, s)`,
    [scheduleId, entries.map((e) => e.assignmentId), entries.map((e) => e.day), entries.map((e) => e.slotId)],
  )
}
