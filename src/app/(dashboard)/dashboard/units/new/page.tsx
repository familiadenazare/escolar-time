import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { UnitForm } from '@/components/units/unit-form'

export default async function NewUnitPage() {
  if (!(await getEditorProfile())) redirect('/dashboard/units')

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="page-title">Nova Unidade Escolar</h1>
        <p className="text-slate text-sm mt-1">Preencha os dados da nova unidade.</p>
      </div>
      <UnitForm />
    </div>
  )
}
