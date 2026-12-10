'use client'

import { useRouter } from 'next/navigation'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormShell, type EmbeddedFormProps } from '@/components/ui/form-shell'
import { createTeacher, updateTeacher } from '@/app/(dashboard)/dashboard/teachers/actions'
import { cn } from '@/lib/utils'

const teacherSchema = z.object({
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  subject_ids: z.array(z.string()),
  // Texto do campo numérico: vazio = sem limite.
  max_weekly_lessons: z
    .string()
    .trim()
    .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 60), 'Informe de 1 a 60 aulas, ou deixe vazio'),
})

type TeacherFormValues = z.infer<typeof teacherSchema>

type Subject = { id: string; name: string; color?: string | null }

interface TeacherFormProps extends EmbeddedFormProps {
  /** Catálogo de disciplinas ativas, para marcar as que o professor leciona. */
  subjects?: Subject[]
  initialData?: {
    id: string
    name: string
    active: boolean
    subject_ids?: string[]
    max_weekly_lessons?: number | null
  }
}

export function TeacherForm({ initialData, subjects = [], embedded, onDone, onCancel }: TeacherFormProps) {
  const router = useRouter()
  const isEditing = !!initialData

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<TeacherFormValues>({
    resolver: zodResolver(teacherSchema),
    defaultValues: {
      name: initialData?.name ?? '',
      subject_ids: initialData?.subject_ids ?? [],
      max_weekly_lessons: initialData?.max_weekly_lessons != null ? String(initialData.max_weekly_lessons) : '',
    },
  })

  async function onSubmit(values: TeacherFormValues) {
    const payload = {
      name: values.name,
      subject_ids: values.subject_ids,
      max_weekly_lessons: values.max_weekly_lessons === '' ? null : Number(values.max_weekly_lessons),
    }
    const result = isEditing ? await updateTeacher(initialData.id, payload) : await createTeacher(payload)

    if (!result.success) {
      toast.error(result.error ?? 'Erro ao salvar professor.')
      return
    }

    toast.success(isEditing ? 'Professor atualizado!' : 'Professor criado!')
    if (onDone) onDone(initialData?.id)
    else router.push('/dashboard/cadastros?tipo=professores')
  }

  return (
    <FormShell embedded={embedded}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="name">Nome *</Label>
          <Input id="name" placeholder="Ex: Maria da Silva" {...register('name')} />
          {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="max_weekly_lessons">Limite de aulas por semana</Label>
          <Input id="max_weekly_lessons" type="number" min={1} max={60} placeholder="sem limite" className="w-40" {...register('max_weekly_lessons')} />
          <p className="text-xs text-cinza">Usado como alerta ao atribuir turmas; vazio = sem limite.</p>
          {errors.max_weekly_lessons && <p className="text-xs text-red-500">{errors.max_weekly_lessons.message}</p>}
        </div>

        {subjects.length > 0 && (
          <div className="space-y-1.5">
            <Label>Disciplinas que leciona</Label>
            <p className="text-xs text-cinza">Só as disciplinas marcadas aparecem ao escolher o professor de uma turma.</p>
            <Controller
              control={control}
              name="subject_ids"
              render={({ field }) => {
                const set = new Set(field.value)
                return (
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {subjects.map((s) => {
                      const on = set.has(s.id)
                      return (
                        <li key={s.id}>
                          <label
                            className={cn(
                              'flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition',
                              on ? 'border-marinho bg-marinho/5 text-marinho' : 'border-areia-escura bg-white text-cinza hover:border-marinho/40'
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={(e) => {
                                const next = new Set(field.value)
                                if (e.target.checked) next.add(s.id)
                                else next.delete(s.id)
                                field.onChange([...next])
                              }}
                            />
                            <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color ?? '#5D6678' }} aria-hidden />
                            <span className="truncate">{s.name}</span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )
              }}
            />
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="outline" onClick={() => (onCancel ? onCancel() : router.push('/dashboard/cadastros?tipo=professores'))} className="cursor-pointer">
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting} className="bg-navy hover:bg-navy-light text-white cursor-pointer">
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Salvando…
              </>
            ) : (
              'Salvar'
            )}
          </Button>
        </div>
      </form>
    </FormShell>
  )
}
