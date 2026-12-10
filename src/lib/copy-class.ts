/**
 * "Copiar tudo de outra turma": deixa a turma de destino igual à de origem em disciplinas
 * (carga e aula dupla), professores e regente; copia a grade só se o destino não tiver
 * grade ativa na mesma vigência. Só para o servidor; roda dentro de uma transação.
 *
 * O que não dá para apagar fica e é informado: disciplina ou professor do destino que já
 * está em algum horário gravado (schedule_entries) não sai — apagar quebraria o horário.
 * A chave de aula agrupada não é copiada: juntar o destino ao grupo da origem é decisão à parte.
 */
import type { Queryable } from '@/lib/db'

export type CopyClassResult = {
  added: number
  updated: number
  removed: number
  /** Disciplinas do destino que não existem na origem, mas estão em horários gravados. */
  keptInUse: string[]
  teachers: number
  homeroom: boolean
  gridCopied: boolean
}

export async function copyClassSetup(q: Queryable, tenantId: string, targetId: string, sourceId: string): Promise<CopyClassResult> {
  if (targetId === sourceId) throw new Error('Escolha uma turma diferente desta.')
  const pair = await q.query<{ id: string; name: string; school_unit_id: string; homeroom_teacher_id: string | null }>(
    'SELECT id, name, school_unit_id, homeroom_teacher_id FROM class_groups WHERE tenant_id = $1 AND id = ANY($2::uuid[])',
    [tenantId, [targetId, sourceId]],
  )
  const target = pair.find((c) => c.id === targetId)
  const source = pair.find((c) => c.id === sourceId)
  if (!target || !source) throw new Error('Turma não encontrada.')

  // 1. Disciplinas: atualiza carga/dupla das que já existem, acrescenta as que faltam.
  const updated = await q.query<{ id: string }>(
    `UPDATE class_subjects t SET weekly_lessons = s.weekly_lessons, allow_double_lesson = s.allow_double_lesson
       FROM class_subjects s
      WHERE t.class_group_id = $1 AND s.class_group_id = $2 AND s.subject_id = t.subject_id
        AND (t.weekly_lessons <> s.weekly_lessons OR t.allow_double_lesson <> s.allow_double_lesson)
     RETURNING t.id`,
    [targetId, sourceId],
  )
  const added = await q.query<{ id: string }>(
    `INSERT INTO class_subjects (class_group_id, subject_id, weekly_lessons, allow_double_lesson)
     SELECT $1, s.subject_id, s.weekly_lessons, s.allow_double_lesson FROM class_subjects s
      WHERE s.class_group_id = $2
        AND NOT EXISTS (SELECT 1 FROM class_subjects t WHERE t.class_group_id = $1 AND t.subject_id = s.subject_id)
     RETURNING id`,
    [targetId, sourceId],
  )

  // 2. Disciplinas que a origem não tem: saem, a não ser que estejam em algum horário gravado.
  const inUse = (alias: string) => `EXISTS (SELECT 1 FROM teaching_assignments ta JOIN schedule_entries e ON e.teaching_assignment_id = ta.id
                     WHERE ta.class_subject_id = ${alias}.id)`
  const extra = await q.query<{ id: string; name: string; used: boolean }>(
    `SELECT t.id, sb.name, ${inUse('t')} AS used
       FROM class_subjects t JOIN subjects sb ON sb.id = t.subject_id
      WHERE t.class_group_id = $1
        AND NOT EXISTS (SELECT 1 FROM class_subjects s WHERE s.class_group_id = $2 AND s.subject_id = t.subject_id)`,
    [targetId, sourceId],
  )
  const removable = extra.filter((x) => !x.used).map((x) => x.id)
  if (removable.length > 0) await q.query('DELETE FROM class_subjects WHERE id = ANY($1::uuid[])', [removable])

  // 3. Professores: o mesmo da origem em cada disciplina (e o vínculo professor–disciplina).
  const assigned = await q.query<{ id: string }>(
    `INSERT INTO teaching_assignments (class_subject_id, teacher_id)
     SELECT t.id, ta.teacher_id
       FROM class_subjects s
       JOIN teaching_assignments ta ON ta.class_subject_id = s.id
       JOIN class_subjects t ON t.class_group_id = $1 AND t.subject_id = s.subject_id
      WHERE s.class_group_id = $2
     ON CONFLICT (class_subject_id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id
       WHERE teaching_assignments.teacher_id IS DISTINCT FROM EXCLUDED.teacher_id
     RETURNING id`,
    [targetId, sourceId],
  )
  await q.query(
    `INSERT INTO teacher_subjects (tenant_id, teacher_id, subject_id)
     SELECT $2, ta.teacher_id, s.subject_id FROM class_subjects s JOIN teaching_assignments ta ON ta.class_subject_id = s.id
      WHERE s.class_group_id = $1
     ON CONFLICT DO NOTHING`,
    [sourceId, tenantId],
  )
  // Disciplina sem professor na origem: tira o do destino (se não estiver em horário gravado).
  await q.query(
    `DELETE FROM teaching_assignments ta USING class_subjects t, class_subjects s
      WHERE ta.class_subject_id = t.id AND t.class_group_id = $1
        AND s.class_group_id = $2 AND s.subject_id = t.subject_id
        AND NOT EXISTS (SELECT 1 FROM teaching_assignments x WHERE x.class_subject_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM schedule_entries e WHERE e.teaching_assignment_id = ta.id)`,
    [targetId, sourceId],
  )

  // 4. Regente.
  const homeroom = target.homeroom_teacher_id !== source.homeroom_teacher_id
  if (homeroom) {
    await q.query('UPDATE class_groups SET homeroom_teacher_id = $2 WHERE id = $1', [targetId, source.homeroom_teacher_id])
  }

  // 5. Grade: copia a ativa da origem se o destino não tiver grade ativa nessa vigência.
  let gridCopied = false
  const srcGrid = await q.one<{ id: string; name: string; shift: string; start_time: string | null; days_of_week: number[]; vigencia: string | null }>(
    `SELECT id, name, shift, start_time, days_of_week, vigencia FROM time_grids
      WHERE class_group_id = $1 AND active ORDER BY vigencia DESC NULLS LAST LIMIT 1`,
    [sourceId],
  )
  if (srcGrid) {
    const has = await q.one<{ id: string }>(
      'SELECT id FROM time_grids WHERE class_group_id = $1 AND active AND vigencia IS NOT DISTINCT FROM $2',
      [targetId, srcGrid.vigencia],
    )
    if (!has) {
      const name = srcGrid.name.includes(source.name) ? srcGrid.name.replace(source.name, target.name) : `${target.name} — ${srcGrid.name}`
      const g = await q.one<{ id: string }>(
        `INSERT INTO time_grids (tenant_id, school_unit_id, class_group_id, name, shift, start_time, days_of_week, vigencia, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7::int[], $8, true) RETURNING id`,
        [tenantId, target.school_unit_id, targetId, name, srcGrid.shift, srcGrid.start_time, srcGrid.days_of_week, srcGrid.vigencia],
      )
      await q.query(
        `INSERT INTO time_slots (time_grid_id, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label)
         SELECT $1, day_of_week, slot_order, duration_minutes, start_time, end_time, type, label FROM time_slots WHERE time_grid_id = $2`,
        [g!.id, srcGrid.id],
      )
      gridCopied = true
    }
  }

  return {
    added: added.length,
    updated: updated.length,
    removed: removable.length,
    keptInUse: extra.filter((x) => x.used).map((x) => x.name),
    teachers: assigned.length,
    homeroom,
    gridCopied,
  }
}
