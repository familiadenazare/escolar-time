import { db } from '@/lib/db'
import { getSelectedYear } from '@/lib/academic-year'
import type { YearClass, YearSummary } from '@/components/years/years-manager'

/** Dados da tela de anos letivos (cards por ano e turmas para a cópia). */
export async function loadYearsData(tenantId: string) {
  const selected = await getSelectedYear(tenantId)

  const [stats, classes] = await Promise.all([
    db.query<Omit<YearSummary, 'status' | 'copied_from'>>(
      `SELECT cg.year,
              count(DISTINCT cg.id)::int AS classes,
              count(DISTINCT cs.id)::int AS subjects,
              count(DISTINCT ta.id)::int AS assignments,
              count(DISTINCT g.id)::int  AS grids,
              (SELECT count(*) FROM generated_schedules s
                WHERE s.tenant_id = $1 AND s.academic_year = cg.year AND s.deleted_at IS NULL)::int AS schedules
         FROM class_groups cg
         LEFT JOIN class_subjects cs       ON cs.class_group_id = cg.id
         LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
         LEFT JOIN time_grids g            ON g.class_group_id = cg.id
        WHERE cg.tenant_id = $1
        GROUP BY cg.year`,
      [tenantId],
    ),
    db.query<YearClass>(
      `SELECT cg.id, cg.name, cg.year, cg.active, cg.shift, su.name AS unit_name
         FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
        WHERE cg.tenant_id = $1
        ORDER BY su.name, cg.name`,
      [tenantId],
    ),
  ])

  const byYear = new Map(stats.map((s) => [s.year, s]))
  const years: YearSummary[] = selected.years.map((y) => ({
    year: y.year,
    status: y.status,
    copied_from: y.copied_from,
    classes: byYear.get(y.year)?.classes ?? 0,
    subjects: byYear.get(y.year)?.subjects ?? 0,
    assignments: byYear.get(y.year)?.assignments ?? 0,
    grids: byYear.get(y.year)?.grids ?? 0,
    schedules: byYear.get(y.year)?.schedules ?? 0,
  }))

  return { years, classes, selectedYear: selected.year }
}
