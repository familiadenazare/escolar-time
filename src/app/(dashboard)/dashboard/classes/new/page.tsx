import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { listActiveTeachers, listActiveUnits } from '@/lib/queries'
import { ClassForm } from '@/components/classes/class-form'
import { getSelectedYear } from '@/lib/academic-year'

export default async function NewClassPage() {
  const editor = await getEditorProfile()
  if (!editor) redirect('/dashboard/classes')

  const [units, teachers, selected] = await Promise.all([
    listActiveUnits(editor.tenant_id),
    listActiveTeachers(editor.tenant_id),
    getSelectedYear(editor.tenant_id),
  ])

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="page-title">Nova Turma</h1>
        <p className="text-slate text-sm mt-1">Cadastre uma nova turma no ano letivo de {selected.year}.</p>
      </div>
      <ClassForm
        units={units}
        teachers={teachers}
        years={selected.years.map((y) => y.year)}
        defaultYear={selected.year}
      />
    </div>
  )
}
