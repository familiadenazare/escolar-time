import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { getSelectedYear } from '@/lib/academic-year'
import { listDrafts, listVigencias } from '@/lib/estudio-data'
import { loadMontarOverview } from '@/lib/montagem-data'
import { MontarHorario } from '@/components/estudio/montar-horario'

export const metadata = { title: 'Montar horário' }

export default async function MontarPage() {
  const editor = await getEditorProfile()
  if (!editor) redirect('/dashboard/schedules')
  const { year } = await getSelectedYear(editor.tenant_id)
  const [overview, drafts, vig] = await Promise.all([
    loadMontarOverview(editor.tenant_id, year),
    listDrafts(editor.tenant_id, year),
    listVigencias(editor.tenant_id, year),
  ])
  return <MontarHorario year={year} overview={overview} drafts={drafts} vigencias={vig.vigencias} hasNoVigencia={vig.hasNoVigencia} />
}
