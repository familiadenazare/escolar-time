import { notFound } from 'next/navigation'
import { requireProfile } from '@/lib/auth/session'
import { listActiveSegments, listActiveUnits } from '@/lib/queries'
import { getSelectedYear } from '@/lib/academic-year'
import { loadMontagem } from '@/lib/montagem-data'
import { MontagemTurma } from '@/components/cadastros/montagem-turma'

export default async function MontagemTurmaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ passo?: string }> }) {
  const { id } = await params
  const { passo } = await searchParams
  const { tenant_id } = await requireProfile()
  const [data, units, segments, selected] = await Promise.all([
    loadMontagem(tenant_id, id),
    listActiveUnits(tenant_id),
    listActiveSegments(tenant_id),
    getSelectedYear(tenant_id),
  ])
  if (!data) notFound()
  const step = Number(passo)
  return (
    <MontagemTurma
      data={data}
      units={units}
      segments={segments}
      years={selected.years.map((y) => y.year)}
      initialStep={Number.isInteger(step) && step >= 1 && step <= 5 ? step : undefined}
    />
  )
}
