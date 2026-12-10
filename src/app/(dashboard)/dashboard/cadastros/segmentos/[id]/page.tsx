import { notFound } from 'next/navigation'
import { requireProfile } from '@/lib/auth/session'
import { getSelectedYear } from '@/lib/academic-year'
import { loadSegmentMatrix } from '@/lib/montagem-data'
import { MatrizSegmento } from '@/components/cadastros/matriz-segmento'

export default async function MatrizSegmentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { tenant_id } = await requireProfile()
  const { year } = await getSelectedYear(tenant_id)
  const data = await loadSegmentMatrix(tenant_id, id, year)
  if (!data) notFound()
  return <MatrizSegmento data={data} year={year} />
}
