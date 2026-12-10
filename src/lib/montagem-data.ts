/**
 * Dados da tela "Montagem da turma" (Cadastros › turma): os cinco passos — dados, grade,
 * matriz de disciplinas, professores e regente — numa consulta só. Só para o servidor.
 */
import { db } from '@/lib/db'

export type MontagemGrid = {
  id: string
  name: string
  vigencia: string | null
  active: boolean
  days: number[]
  /** Aulas (slots LESSON) por semana. */
  lessons: number
  routines: { day: number; order: number; label: string | null; start: string; end: string }[]
  /** Todos os horários da grade, para a prévia na tela da turma. */
  slots: { day: number; order: number; type: string; label: string | null; start: string; end: string }[]
}

export type MontagemSubject = {
  classSubjectId: string
  subjectId: string
  name: string
  color: string | null
  weekly: number
  allowDouble: boolean
  groupKey: string | null
  teacherId: string | null
  teacherName: string | null
}

export type MontagemTeacher = { id: string; name: string; load: number; maxWeekly: number | null; /** Disciplinas vinculadas. */ subjectIds: string[] }

export type MontagemData = {
  cls: {
    id: string
    name: string
    shift: string | null
    year: number
    active: boolean
    unitId: string
    unitName: string
    segmentId: string | null
    segmentName: string | null
    segmentColor: string | null
    homeroomId: string | null
    homeroomName: string | null
  }
  grids: MontagemGrid[]
  subjects: MontagemSubject[]
  teachers: MontagemTeacher[]
  catalog: { id: string; name: string; color: string | null }[]
  /** Matriz padrão do segmento da turma. */
  matrix: { subjectId: string; name: string; weekly: number; allowDouble: boolean }[]
  /** Turmas do mesmo segmento e ano com grade: fonte para "copiar grade de". */
  siblings: { classId: string; className: string; gridId: string; gridName: string; vigencia: string | null; lessons: number }[]
  /** Outras turmas do ano com as disciplinas delas: fonte para "copiar disciplinas de". */
  others: { id: string; name: string; unitName: string; segmentName: string | null; subjects: { subjectId: string; weekly: number; allowDouble: boolean }[] }[]
  /** Rascunhos e horários do ano (para o passo final). */
  schedules: { drafts: number; completed: number }
}

export async function loadMontagem(tenantId: string, classId: string): Promise<MontagemData | null> {
  const cls = await db.one<MontagemData['cls']>(
    `SELECT cg.id, cg.name, cg.shift, cg.year, cg.active, su.id AS "unitId", su.name AS "unitName",
            sg.id AS "segmentId", sg.name AS "segmentName", sg.color AS "segmentColor",
            t.id AS "homeroomId", t.name AS "homeroomName"
       FROM class_groups cg
       JOIN school_units su ON su.id = cg.school_unit_id
       LEFT JOIN segments sg ON sg.id = cg.segment_id
       LEFT JOIN teachers t ON t.id = cg.homeroom_teacher_id
      WHERE cg.id = $1 AND cg.tenant_id = $2`,
    [classId, tenantId],
  )
  if (!cls) return null

  const [grids, subjects, teachers, catalog, matrix, siblings, sched, others] = await Promise.all([
    db.query<MontagemGrid>(
      `SELECT g.id, g.name, g.vigencia, g.active, g.days_of_week AS days,
              (SELECT count(*) FROM time_slots s WHERE s.time_grid_id = g.id AND s.type = 'LESSON')::int AS lessons,
              coalesce((SELECT json_agg(json_build_object('day', s.day_of_week, 'order', s.slot_order, 'label', s.label,
                                                          'start', left(s.start_time, 5), 'end', left(s.end_time, 5))
                                        ORDER BY s.day_of_week, s.slot_order)
                          FROM time_slots s WHERE s.time_grid_id = g.id AND s.type = 'ROUTINE'), '[]') AS routines,
              coalesce((SELECT json_agg(json_build_object('day', s.day_of_week, 'order', s.slot_order, 'type', s.type, 'label', s.label,
                                                          'start', left(s.start_time, 5), 'end', left(s.end_time, 5))
                                        ORDER BY s.day_of_week, s.slot_order)
                          FROM time_slots s WHERE s.time_grid_id = g.id AND s.day_of_week IS NOT NULL), '[]') AS slots
         FROM time_grids g WHERE g.class_group_id = $1 AND g.tenant_id = $2
        ORDER BY g.active DESC, g.vigencia DESC NULLS LAST, g.name`,
      [classId, tenantId],
    ),
    db.query<MontagemSubject>(
      `SELECT cs.id AS "classSubjectId", s.id AS "subjectId", s.name, s.color, cs.weekly_lessons AS weekly,
              cs.allow_double_lesson AS "allowDouble", cs.group_key AS "groupKey",
              ta.teacher_id AS "teacherId", t.name AS "teacherName"
         FROM class_subjects cs
         JOIN subjects s ON s.id = cs.subject_id
         LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
         LEFT JOIN teachers t ON t.id = ta.teacher_id
        WHERE cs.class_group_id = $1
        ORDER BY s.name`,
      [classId],
    ),
    db.query<MontagemTeacher>(
      `SELECT t.id, t.name, t.max_weekly_lessons AS "maxWeekly",
              coalesce((SELECT sum(cs.weekly_lessons) FROM teaching_assignments ta
                         JOIN class_subjects cs ON cs.id = ta.class_subject_id
                         JOIN class_groups cg ON cg.id = cs.class_group_id
                        WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.active), 0)::int AS load,
              coalesce((SELECT json_agg(ts.subject_id) FROM teacher_subjects ts WHERE ts.teacher_id = t.id), '[]') AS "subjectIds"
         FROM teachers t WHERE t.tenant_id = $1 AND t.active ORDER BY t.name`,
      [tenantId, cls.year],
    ),
    db.query<{ id: string; name: string; color: string | null }>(
      'SELECT id, name, color FROM subjects WHERE tenant_id = $1 AND active ORDER BY name',
      [tenantId],
    ),
    cls.segmentId
      ? db.query<{ subjectId: string; name: string; weekly: number; allowDouble: boolean }>(
          `SELECT ss.subject_id AS "subjectId", s.name, ss.weekly_lessons AS weekly, ss.allow_double_lesson AS "allowDouble"
             FROM segment_subjects ss JOIN subjects s ON s.id = ss.subject_id
            WHERE ss.segment_id = $1 ORDER BY ss.sort_order, s.name`,
          [cls.segmentId],
        )
      : Promise.resolve([]),
    db.query<MontagemData['siblings'][number]>(
      `SELECT cg.id AS "classId", cg.name AS "className", g.id AS "gridId", g.name AS "gridName", g.vigencia,
              (SELECT count(*) FROM time_slots s WHERE s.time_grid_id = g.id AND s.type = 'LESSON')::int AS lessons
         FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
        WHERE g.tenant_id = $1 AND g.active AND cg.id <> $2 AND cg.year = $3 AND cg.active
          AND ($4::uuid IS NULL OR cg.segment_id = $4::uuid)
        ORDER BY cg.name, g.vigencia DESC NULLS LAST`,
      [tenantId, classId, cls.year, cls.segmentId],
    ),
    db.one<{ drafts: number; completed: number }>(
      `SELECT count(*) FILTER (WHERE status = 'DRAFT')::int AS drafts,
              count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed
         FROM generated_schedules WHERE tenant_id = $1 AND academic_year = $2 AND deleted_at IS NULL`,
      [tenantId, cls.year],
    ),
    db.query<MontagemData['others'][number]>(
      `SELECT cg.id, cg.name, su.name AS "unitName", sg.name AS "segmentName",
              coalesce((SELECT json_agg(json_build_object('subjectId', cs.subject_id, 'weekly', cs.weekly_lessons, 'allowDouble', cs.allow_double_lesson))
                          FROM class_subjects cs WHERE cs.class_group_id = cg.id), '[]') AS subjects
         FROM class_groups cg
         JOIN school_units su ON su.id = cg.school_unit_id
         LEFT JOIN segments sg ON sg.id = cg.segment_id
        WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active AND cg.id <> $3
          AND EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_group_id = cg.id)
        ORDER BY (cg.segment_id IS NOT DISTINCT FROM $4::uuid) DESC, su.name, cg.name`,
      [tenantId, cls.year, classId, cls.segmentId],
    ),
  ])

  return { cls, grids, subjects, teachers, catalog, matrix, siblings, schedules: sched ?? { drafts: 0, completed: 0 }, others }
}

export type SegmentMatrixData = {
  segment: { id: string; name: string; code: string; color: string }
  rows: { id: string; subjectId: string; name: string; color: string | null; weekly: number; allowDouble: boolean; sortOrder: number }[]
  catalog: { id: string; name: string; color: string | null }[]
  /** Turmas do segmento no ano, com quantas disciplinas da matriz ainda faltam em cada uma. */
  classes: { id: string; name: string; unitName: string; missing: number; subjects: number }[]
}

export async function loadSegmentMatrix(tenantId: string, segmentId: string, year: number): Promise<SegmentMatrixData | null> {
  const segment = await db.one<SegmentMatrixData['segment']>(
    'SELECT id, name, code, color FROM segments WHERE id = $1 AND tenant_id = $2',
    [segmentId, tenantId],
  )
  if (!segment) return null
  const [rows, catalog, classes] = await Promise.all([
    db.query<SegmentMatrixData['rows'][number]>(
      `SELECT ss.id, s.id AS "subjectId", s.name, s.color, ss.weekly_lessons AS weekly, ss.allow_double_lesson AS "allowDouble", ss.sort_order AS "sortOrder"
         FROM segment_subjects ss JOIN subjects s ON s.id = ss.subject_id
        WHERE ss.segment_id = $1 ORDER BY ss.sort_order, s.name`,
      [segmentId],
    ),
    db.query<{ id: string; name: string; color: string | null }>(
      'SELECT id, name, color FROM subjects WHERE tenant_id = $1 AND active ORDER BY name',
      [tenantId],
    ),
    db.query<SegmentMatrixData['classes'][number]>(
      `SELECT cg.id, cg.name, su.name AS "unitName",
              (SELECT count(*) FROM segment_subjects ss WHERE ss.segment_id = $1
                 AND NOT EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_group_id = cg.id AND cs.subject_id = ss.subject_id))::int AS missing,
              (SELECT count(*) FROM class_subjects cs WHERE cs.class_group_id = cg.id)::int AS subjects
         FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
        WHERE cg.segment_id = $1 AND cg.tenant_id = $2 AND cg.year = $3 AND cg.active
        ORDER BY su.name, cg.name`,
      [segmentId, tenantId, year],
    ),
  ])
  return { segment, rows, catalog, classes }
}

// ─── Montar horário: visão geral para escolher turma ou segmento ─────────────

export type MontarClass = { id: string; name: string; unitName: string; segmentId: string | null; steps: number; weekly: number; gridLessons: number | null; noTeacher: number }
export type MontarSegment = { id: string; name: string; color: string; classes: MontarClass[] }

export async function loadMontarOverview(tenantId: string, year: number): Promise<{ segments: MontarSegment[]; unassigned: MontarClass[] }> {
  const [segments, rows] = await Promise.all([
    db.query<{ id: string; name: string; color: string }>(
      'SELECT id, name, color FROM segments WHERE tenant_id = $1 AND active ORDER BY sort_order, name',
      [tenantId],
    ),
    db.query<{
      id: string
      name: string
      unitName: string
      segmentId: string | null
      hasHomeroom: boolean
      subjects: number
      noTeacher: number
      weekly: number
      gridLessons: number | null
    }>(
      `SELECT cg.id, cg.name, su.name AS "unitName", cg.segment_id AS "segmentId",
              (cg.homeroom_teacher_id IS NOT NULL) AS "hasHomeroom",
              (SELECT count(*) FROM class_subjects cs WHERE cs.class_group_id = cg.id)::int AS subjects,
              (SELECT count(*) FROM class_subjects cs WHERE cs.class_group_id = cg.id
                 AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_subject_id = cs.id))::int AS "noTeacher",
              coalesce((SELECT sum(cs.weekly_lessons) FROM class_subjects cs WHERE cs.class_group_id = cg.id), 0)::int AS weekly,
              (SELECT count(*)::int FROM time_slots s JOIN time_grids g ON g.id = s.time_grid_id
                WHERE g.class_group_id = cg.id AND g.active AND s.type = 'LESSON'
                  AND g.id = (SELECT g2.id FROM time_grids g2 WHERE g2.class_group_id = cg.id AND g2.active
                              ORDER BY g2.vigencia DESC NULLS LAST LIMIT 1)) AS "gridLessons"
         FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
        WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active
        ORDER BY su.name, cg.name`,
      [tenantId, year],
    ),
  ])
  const toClass = (r: (typeof rows)[number]): MontarClass => {
    let steps = 0
    if (r.segmentId) steps++
    if (r.gridLessons != null && r.gridLessons > 0) steps++
    if (r.subjects > 0) steps++
    if (r.subjects > 0 && r.noTeacher === 0) steps++
    if (r.hasHomeroom) steps++
    return { id: r.id, name: r.name, unitName: r.unitName, segmentId: r.segmentId, steps, weekly: r.weekly, gridLessons: r.gridLessons != null && r.gridLessons > 0 ? r.gridLessons : null, noTeacher: r.noTeacher }
  }
  const classes = rows.map(toClass)
  return {
    segments: segments.map((s) => ({ ...s, classes: classes.filter((c) => c.segmentId === s.id) })).filter((s) => s.classes.length > 0),
    unassigned: classes.filter((c) => !c.segmentId),
  }
}
