import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { GenerateScheduleForm } from '@/components/schedule/generate-schedule-form'
import { getSelectedYear } from '@/lib/academic-year'

export default async function GeneratePage() {
  const editor = await getEditorProfile()
  if (!editor) redirect('/dashboard/schedules')

  const { year } = await getSelectedYear(editor.tenant_id)

  // Só o ano letivo escolhido: horários de referência e vigências das grades das turmas dele.
  const [schedules, grids] = await Promise.all([
    db.query<{ id: string; name: string; created_at: string; score: number | null; status: string }>(
      `SELECT id, name, created_at, score, status FROM generated_schedules
        WHERE tenant_id = $1 AND deleted_at IS NULL AND academic_year = $2 ORDER BY created_at DESC`,
      [editor.tenant_id, year],
    ),
    db.query<{ vigencia: string | null }>(
      `SELECT g.vigencia FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
        WHERE g.tenant_id = $1 AND g.active AND cg.active AND cg.year = $2`,
      [editor.tenant_id, year],
    ),
  ])

  const vigencias = [
    ...new Set(grids.map((g) => g.vigencia).filter((v): v is string => !!v)),
  ].sort((a, b) => b.localeCompare(a, 'pt-BR', { numeric: true }))
  const hasNoVigencia = grids.some((g) => !g.vigencia)

  return (
    <GenerateScheduleForm
      existingSchedules={schedules}
      vigencias={vigencias}
      hasNoVigencia={hasNoVigencia}
      academicYear={year}
    />
  )
}
