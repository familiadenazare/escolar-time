import { redirect } from 'next/navigation'
import { getEditorProfile } from '@/lib/auth/session'
import { TeacherForm } from '@/components/teachers/teacher-form'

export default async function NewTeacherPage() {
  if (!(await getEditorProfile())) redirect('/dashboard/teachers')

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="page-title">Novo Professor</h1>
        <p className="text-slate text-sm mt-1">Preencha os dados do novo professor.</p>
      </div>
      <TeacherForm />
    </div>
  )
}
