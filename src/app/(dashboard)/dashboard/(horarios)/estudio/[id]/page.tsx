import { notFound, redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { requireProfile } from '@/lib/auth/session'
import { loadDraft, loadDraftLessons, loadStudioData } from '@/lib/estudio-data'
import { Estudio } from '@/components/estudio/estudio'

export default async function EstudioDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { tenant_id } = await requireProfile()

  const draft = await loadDraft(db, tenant_id, id)
  if (!draft) notFound()
  // Publicado (ou qualquer horário que não seja rascunho): abre a tela de consulta.
  if (draft.status !== 'DRAFT') redirect(`/dashboard/schedules/${id}`)

  const year = draft.academic_year ?? new Date().getFullYear()
  const [data, lessons] = await Promise.all([loadStudioData(tenant_id, year, draft.vigencia), loadDraftLessons(db, id)])

  return (
    <Estudio
      draft={{
        id: draft.id,
        name: draft.name,
        year,
        parentId: draft.parent_id,
        parentName: draft.parent_deleted ? null : draft.parent_name,
        vigencia: draft.vigencia ?? null,
        deleted: !!draft.deleted_at,
        updatedAt: draft.updated_at,
      }}
      data={data}
      initialLessons={lessons}
    />
  )
}
