import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { GridForm } from '@/components/grids/grid-form'
import { getSelectedYear } from '@/lib/academic-year'

async function loadVigencias(tenantId: string) {
  const rows = await db.query<{ vigencia: string }>(
    'SELECT DISTINCT vigencia FROM time_grids WHERE tenant_id = $1 AND vigencia IS NOT NULL',
    [tenantId],
  )
  return rows.map((r) => r.vigencia).sort((a, b) => b.localeCompare(a, 'pt-BR', { numeric: true }))
}

interface NewGridPageProps {
  searchParams: Promise<{ vigencia?: string; turma?: string }>
}

export default async function NewGridPage({ searchParams }: NewGridPageProps) {
  const editor = await getEditorProfile()
  if (!editor) redirect('/dashboard/grids')

  const { vigencia, turma } = await searchParams
  const { year } = await getSelectedYear(editor.tenant_id)
  const [classGroups, vigencias] = await Promise.all([
    db.query<{ id: string; name: string; school_units: { id: string; name: string } }>(
      `SELECT cg.id, cg.name, json_build_object('id', su.id, 'name', su.name) AS school_units
         FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
        WHERE cg.tenant_id = $1 AND cg.active AND cg.year = $2
        ORDER BY cg.name`,
      [editor.tenant_id, year],
    ),
    loadVigencias(editor.tenant_id),
  ])

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="page-title">Nova Grade Horária</h1>
        <p className="text-slate text-sm mt-1">
          Configure os horários de aulas e intervalos para cada dia da semana.
        </p>
      </div>
      <GridForm
        classGroups={classGroups}
        vigencias={vigencias}
        defaultVigencia={vigencia ?? vigencias[0] ?? ''}
        defaultClassGroupId={turma && classGroups.some((c) => c.id === turma) ? turma : undefined}
        returnTo={turma ? `/dashboard/cadastros/turmas/${turma}?passo=2` : undefined}
      />
    </div>
  )
}
