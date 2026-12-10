import { db } from '@/lib/db'
import { requireProfile } from '@/lib/auth/session'
import { getSelectedYear } from '@/lib/academic-year'
import { listDrafts, listVigencias } from '@/lib/estudio-data'
import { EstudioHome } from '@/components/estudio/estudio-home'

export default async function EstudioPage() {
  const { tenant_id } = await requireProfile()
  const { year } = await getSelectedYear(tenant_id)

  const [drafts, completed, vig] = await Promise.all([
    listDrafts(tenant_id, year),
    db.query<{ id: string; name: string; created_at: string; score: number | null; is_baseline: boolean }>(
      `SELECT id, name, created_at, score, is_baseline FROM generated_schedules
        WHERE tenant_id = $1 AND deleted_at IS NULL AND academic_year = $2 AND status = 'COMPLETED'
        ORDER BY is_baseline DESC, created_at DESC`,
      [tenant_id, year],
    ),
    listVigencias(tenant_id, year),
  ])

  return <EstudioHome year={year} drafts={drafts} completed={completed} vigencias={vig.vigencias} hasNoVigencia={vig.hasNoVigencia} />
}
