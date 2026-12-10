/**
 * Dados da tela Cadastros › Mapa: a árvore unidade → segmento → turma, com as
 * disciplinas (e o professor de cada uma) e os professores de cada turma, mais
 * as listas para os painéis de atribuição. Só para o servidor.
 */
import { db } from '@/lib/db'

export type MapaSubject = {
  classSubjectId: string
  subjectId: string
  name: string
  code: string
  color: string
  weekly: number
  allowDouble: boolean
  groupKey: string | null
  teacherId: string | null
  teacherName: string | null
}

export type MapaClass = {
  id: string
  name: string
  shift: string | null
  active: boolean
  unitId: string
  segmentId: string | null
  homeroomId: string | null
  homeroomName: string | null
  hasGrid: boolean
  subjects: MapaSubject[]
}

export type MapaSegment = { id: string; name: string; code: string; color: string; sortOrder: number; classes: MapaClass[] }

export type MapaUnit = {
  id: string
  name: string
  code: string
  segments: MapaSegment[]
  /** Turmas sem segmento, para a coordenação classificar. */
  unassigned: MapaClass[]
}

export type MapaTeacher = {
  id: string
  name: string
  /** Aulas por semana já atribuídas no ano (todas as turmas). */
  load: number
  maxWeekly: number | null
  /** Turmas em que é regente. */
  homerooms: number
  /** Disciplinas vinculadas (habilitação). */
  subjectIds: string[]
}

export type MapaData = {
  units: MapaUnit[]
  segments: { id: string; name: string; code: string; color: string }[]
  teachers: MapaTeacher[]
  subjects: { id: string; name: string; code: string; color: string }[]
}

type ClassRow = Omit<MapaClass, 'subjects'> & { subjects: MapaSubject[] | null }

export async function loadMapa(tenantId: string, year: number): Promise<MapaData> {
  const [units, segments, classes, teachers, subjects] = await Promise.all([
    db.query<{ id: string; name: string; code: string }>(
      'SELECT id, name, code FROM school_units WHERE tenant_id = $1 AND active ORDER BY name',
      [tenantId],
    ),
    db.query<{ id: string; name: string; code: string; color: string; sortOrder: number }>(
      'SELECT id, name, code, color, sort_order AS "sortOrder" FROM segments WHERE tenant_id = $1 AND active ORDER BY sort_order, name',
      [tenantId],
    ),
    db.query<ClassRow>(
      `SELECT cg.id, cg.name, cg.shift, cg.active, cg.school_unit_id AS "unitId", cg.segment_id AS "segmentId",
              cg.homeroom_teacher_id AS "homeroomId", t.name AS "homeroomName",
              EXISTS (SELECT 1 FROM time_grids g WHERE g.class_group_id = cg.id AND g.active) AS "hasGrid",
              coalesce((
                SELECT json_agg(json_build_object(
                  'classSubjectId', cs.id, 'subjectId', s.id, 'name', s.name, 'code', s.code, 'color', s.color,
                  'weekly', cs.weekly_lessons, 'allowDouble', cs.allow_double_lesson, 'groupKey', cs.group_key,
                  'teacherId', ta.teacher_id, 'teacherName', tt.name) ORDER BY s.name)
                  FROM class_subjects cs
                  JOIN subjects s ON s.id = cs.subject_id
                  LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
                  LEFT JOIN teachers tt ON tt.id = ta.teacher_id
                 WHERE cs.class_group_id = cg.id), '[]') AS subjects
         FROM class_groups cg
         LEFT JOIN teachers t ON t.id = cg.homeroom_teacher_id
        WHERE cg.tenant_id = $1 AND cg.year = $2
        ORDER BY cg.name`,
      [tenantId, year],
    ),
    db.query<MapaTeacher>(
      `SELECT t.id, t.name, t.max_weekly_lessons AS "maxWeekly",
              coalesce((SELECT sum(cs.weekly_lessons) FROM teaching_assignments ta
                         JOIN class_subjects cs ON cs.id = ta.class_subject_id
                         JOIN class_groups cg ON cg.id = cs.class_group_id
                        WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.active), 0)::int AS load,
              (SELECT count(*) FROM class_groups cg WHERE cg.homeroom_teacher_id = t.id AND cg.year = $2 AND cg.active)::int AS homerooms,
              coalesce((SELECT json_agg(ts.subject_id) FROM teacher_subjects ts WHERE ts.teacher_id = t.id), '[]') AS "subjectIds"
         FROM teachers t WHERE t.tenant_id = $1 AND t.active ORDER BY t.name`,
      [tenantId, year],
    ),
    db.query<{ id: string; name: string; code: string; color: string }>(
      'SELECT id, name, code, color FROM subjects WHERE tenant_id = $1 AND active ORDER BY name',
      [tenantId],
    ),
  ])

  const byUnit = new Map<string, MapaUnit>()
  for (const u of units) {
    byUnit.set(u.id, {
      ...u,
      segments: segments.map((s) => ({ ...s, classes: [] })),
      unassigned: [],
    })
  }
  for (const row of classes) {
    const unit = byUnit.get(row.unitId)
    if (!unit) continue // unidade inativa
    const c: MapaClass = { ...row, subjects: row.subjects ?? [] }
    const seg = row.segmentId ? unit.segments.find((s) => s.id === row.segmentId) : undefined
    if (seg) seg.classes.push(c)
    else unit.unassigned.push(c)
  }
  // Só os segmentos que têm turma na unidade.
  for (const u of byUnit.values()) u.segments = u.segments.filter((s) => s.classes.length > 0)

  return { units: [...byUnit.values()], segments, teachers, subjects }
}
