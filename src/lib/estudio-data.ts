// Dados do Estúdio de horários (servidor). O rascunho é um generated_schedules com status
// DRAFT; as aulas ficam em schedule_entries como em qualquer horário. A "foto" das turmas,
// grades, atribuições e restrições vai inteira para o navegador: o Estúdio confere choques
// e restrições na hora, sem ida ao servidor, com o mesmo critério do motor.

import { db, type Queryable } from '@/lib/db'
import { normalizeConstraint, pickGrid, type RawConstraint, type RawTimeGrid } from '@/engine/data-loader'
import type { Lesson, StudioAssignment, StudioClass, StudioData, StudioSlot, StudioTeacher, StudioUnassigned } from '@/components/estudio/model'

export type DraftInfo = {
  id: string
  name: string
  status: string | null
  academic_year: number | null
  parent_id: string | null
  parent_name: string | null
  parent_deleted: boolean
  is_baseline: boolean
  baseline_weight: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  config_snapshot: Record<string, unknown> | null
  /** Vigência das grades (null = grades sem vigência; undefined = a mais recente de cada turma). */
  vigencia: string | null | undefined
}

export async function loadDraft(q: Queryable, tenantId: string, id: string): Promise<DraftInfo | null> {
  const row = await q.one<Omit<DraftInfo, 'vigencia'>>(
    `SELECT g.id, g.name, g.status, g.academic_year, g.parent_id, p.name AS parent_name,
            (p.deleted_at IS NOT NULL) AS parent_deleted,
            g.is_baseline, g.baseline_weight, g.created_at, g.updated_at, g.deleted_at, g.config_snapshot
       FROM generated_schedules g
       LEFT JOIN generated_schedules p ON p.id = g.parent_id
      WHERE g.id = $1 AND g.tenant_id = $2`,
    [id, tenantId],
  )
  if (!row) return null
  const snap = row.config_snapshot
  const vigencia = snap && 'vigencia' in snap ? ((snap.vigencia as string | null) ?? null) : undefined
  return { ...row, vigencia }
}

export type DraftListItem = {
  id: string
  name: string
  parent_name: string | null
  created_at: string
  updated_at: string
  author: string | null
  lessons: number
}

/** Rascunhos abertos do ano letivo, mais recentes primeiro. */
export function listDrafts(tenantId: string, year: number) {
  return db.query<DraftListItem>(
    `SELECT g.id, g.name, p.name AS parent_name, g.created_at, g.updated_at, pr.name AS author,
            (SELECT count(*) FROM schedule_entries e WHERE e.generated_schedule_id = g.id)::int AS lessons
       FROM generated_schedules g
       LEFT JOIN generated_schedules p ON p.id = g.parent_id
       LEFT JOIN profiles pr ON pr.id = g.created_by
      WHERE g.tenant_id = $1 AND g.status = 'DRAFT' AND g.deleted_at IS NULL AND g.academic_year = $2
      ORDER BY g.updated_at DESC`,
    [tenantId, year],
  )
}

export async function loadDraftLessons(q: Queryable, draftId: string): Promise<Lesson[]> {
  const rows = await q.query<{ id: string; teaching_assignment_id: string; day_of_week: number; time_slot_id: string; locked: boolean }>(
    `SELECT id, teaching_assignment_id, day_of_week, time_slot_id, locked
       FROM schedule_entries WHERE generated_schedule_id = $1 ORDER BY day_of_week, time_slot_id`,
    [draftId],
  )
  return rows.map((r) => ({ id: r.id, assignmentId: r.teaching_assignment_id, day: r.day_of_week, slotId: r.time_slot_id, locked: r.locked }))
}

type ClassRow = {
  id: string
  name: string
  shift: string | null
  unit_id: string
  unit_name: string
  segment_id: string | null
  segment_name: string | null
  segment_color: string | null
  homeroom_id: string | null
  homeroom_name: string | null
  time_grids: RawTimeGrid[]
  class_subjects: {
    id: string
    weekly_lessons: number
    allow_double_lesson: boolean
    group_key: string | null
    subject: { id: string; name: string; color: string | null }
    assignment: { id: string; teacher_id: string; teacher_name: string } | null
  }[]
}

/** Turmas ativas do ano com grade (da vigência), disciplinas, professores e restrições. */
export async function loadStudioData(tenantId: string, year: number, vigencia: string | null | undefined): Promise<StudioData> {
  const [rows, constraints, teachers] = await Promise.all([
    db.query<ClassRow>(
      `SELECT cg.id, cg.name, cg.shift, su.id AS unit_id, su.name AS unit_name,
              sg.id AS segment_id, sg.name AS segment_name, sg.color AS segment_color,
              t.id AS homeroom_id, t.name AS homeroom_name,
              coalesce((
                SELECT json_agg(json_build_object(
                  'id', g.id, 'class_group_id', g.class_group_id, 'start_time', g.start_time,
                  'days_of_week', g.days_of_week, 'active', g.active, 'vigencia', g.vigencia,
                  'time_slots', coalesce((
                    SELECT json_agg(json_build_object(
                      'id', ts.id, 'day_of_week', ts.day_of_week, 'slot_order', ts.slot_order,
                      'duration_minutes', ts.duration_minutes, 'type', ts.type,
                      'start_time', ts.start_time, 'end_time', ts.end_time, 'label', ts.label)
                      ORDER BY ts.day_of_week, ts.slot_order)
                      FROM time_slots ts WHERE ts.time_grid_id = g.id), '[]')))
                  FROM time_grids g WHERE g.class_group_id = cg.id), '[]') AS time_grids,
              coalesce((
                SELECT json_agg(json_build_object(
                  'id', cs.id, 'weekly_lessons', cs.weekly_lessons, 'allow_double_lesson', cs.allow_double_lesson,
                  'group_key', cs.group_key,
                  'subject', json_build_object('id', s.id, 'name', s.name, 'color', s.color),
                  'assignment', (SELECT json_build_object('id', ta.id, 'teacher_id', ta.teacher_id, 'teacher_name', tt.name)
                                   FROM teaching_assignments ta JOIN teachers tt ON tt.id = ta.teacher_id
                                  WHERE ta.class_subject_id = cs.id)) ORDER BY s.name)
                  FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id
                 WHERE cs.class_group_id = cg.id), '[]') AS class_subjects
         FROM class_groups cg
         JOIN school_units su ON su.id = cg.school_unit_id
         LEFT JOIN segments sg ON sg.id = cg.segment_id
         LEFT JOIN teachers t ON t.id = cg.homeroom_teacher_id
        WHERE cg.tenant_id = $1 AND cg.active AND cg.year = $2
        ORDER BY su.name, sg.sort_order NULLS LAST, cg.name`,
      [tenantId, year],
    ),
    db.query<RawConstraint>(
      `SELECT id, teacher_id, type, priority, days_of_week, school_unit_id, subject_id, time_from, time_to,
              slot_order, min_gap_slots, value, active
         FROM teacher_constraints WHERE tenant_id = $1 AND active`,
      [tenantId],
    ),
    db.query<StudioTeacher>(
      `SELECT t.id, t.name, t.max_weekly_lessons AS "maxWeekly",
              coalesce((SELECT sum(cs.weekly_lessons) FROM teaching_assignments ta
                         JOIN class_subjects cs ON cs.id = ta.class_subject_id
                         JOIN class_groups cg ON cg.id = cs.class_group_id
                        WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.active), 0)::int AS load,
              coalesce((SELECT json_agg(ts.subject_id) FROM teacher_subjects ts WHERE ts.teacher_id = t.id), '[]') AS "subjectIds"
         FROM teachers t WHERE t.tenant_id = $1 AND t.active ORDER BY t.name`,
      [tenantId, year],
    ),
  ])

  const classes: StudioClass[] = []
  const assignments: StudioAssignment[] = []
  const unassigned: StudioUnassigned[] = []
  for (const r of rows) {
    const grid = pickGrid(r.time_grids ?? [], vigencia)
    const slots: StudioSlot[] = []
    for (const s of grid?.time_slots ?? []) {
      if (s.day_of_week == null || !s.start_time || !s.end_time) continue
      const type = s.type === 'BREAK' || s.type === 'ROUTINE' ? s.type : 'LESSON'
      slots.push({ id: s.id, classId: r.id, day: s.day_of_week, order: s.slot_order, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), type, label: s.label })
    }
    classes.push({
      id: r.id,
      name: r.name,
      unitId: r.unit_id,
      unitName: r.unit_name,
      segmentId: r.segment_id,
      segmentName: r.segment_name,
      segmentColor: r.segment_color,
      shift: r.shift,
      homeroomTeacherId: r.homeroom_id,
      homeroomTeacherName: r.homeroom_name,
      gridId: grid?.id ?? null,
      slots,
    })
    for (const cs of r.class_subjects ?? []) {
      if (cs.assignment) {
        assignments.push({
          id: cs.assignment.id,
          classSubjectId: cs.id,
          classId: r.id,
          subjectId: cs.subject.id,
          subjectName: cs.subject.name,
          subjectColor: cs.subject.color,
          teacherId: cs.assignment.teacher_id,
          teacherName: cs.assignment.teacher_name,
          weekly: cs.weekly_lessons,
          allowDouble: cs.allow_double_lesson,
          groupKey: cs.group_key,
        })
      } else {
        unassigned.push({ classSubjectId: cs.id, classId: r.id, subjectId: cs.subject.id, subjectName: cs.subject.name, subjectColor: cs.subject.color, weekly: cs.weekly_lessons })
      }
    }
  }

  return {
    classes,
    assignments,
    unassigned,
    constraints: constraints.map((c) => ({ ...normalizeConstraint(c), teacherId: c.teacher_id })),
    teachers,
  }
}

/** Vigências com grades ativas nas turmas do ano (para começar um rascunho do zero). */
export async function listVigencias(tenantId: string, year: number): Promise<{ vigencias: string[]; hasNoVigencia: boolean }> {
  const grids = await db.query<{ vigencia: string | null }>(
    `SELECT DISTINCT g.vigencia FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
      WHERE g.tenant_id = $1 AND g.active AND cg.active AND cg.year = $2`,
    [tenantId, year],
  )
  const vigencias = grids
    .map((g) => g.vigencia)
    .filter((v): v is string => !!v)
    .sort((a, b) => b.localeCompare(a, 'pt-BR', { numeric: true }))
  return { vigencias, hasNoVigencia: grids.some((g) => !g.vigencia) }
}

/** Regrava as aulas do rascunho (apaga e insere — centenas de linhas, via arrays). */
export async function replaceDraftLessons(
  q: Queryable,
  draftId: string,
  lessons: { assignmentId: string; day: number; slotId: string; locked: boolean }[],
) {
  await q.query('DELETE FROM schedule_entries WHERE generated_schedule_id = $1', [draftId])
  if (lessons.length === 0) return
  await q.query(
    `INSERT INTO schedule_entries (generated_schedule_id, teaching_assignment_id, day_of_week, time_slot_id, locked)
     SELECT $1, a, d, s, k FROM unnest($2::uuid[], $3::int[], $4::uuid[], $5::boolean[]) AS t(a, d, s, k)
     ON CONFLICT DO NOTHING`,
    [draftId, lessons.map((l) => l.assignmentId), lessons.map((l) => l.day), lessons.map((l) => l.slotId), lessons.map((l) => l.locked)],
  )
}
