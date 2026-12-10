'use client'

import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormShell, type EmbeddedFormProps } from '@/components/ui/form-shell'
import { cn } from '@/lib/utils'
import { createClass, updateClass } from '@/app/(dashboard)/dashboard/classes/actions'

const SHIFT_OPTIONS = [
  { value: 'MORNING', label: 'Matutino' },
  { value: 'AFTERNOON', label: 'Vespertino' },
  { value: 'EVENING', label: 'Noturno' },
] as const

const classSchema = z.object({
  school_unit_id: z.string().uuid('Selecione uma unidade escolar'),
  name: z
    .string()
    .min(2, 'Nome deve ter pelo menos 2 caracteres')
    .max(50, 'Nome deve ter no máximo 50 caracteres'),
  shift: z.enum(['MORNING', 'AFTERNOON', 'EVENING'], {
    message: 'Selecione um turno',
  }),
  year: z.number().int().min(2020, 'Ano inválido').max(2100, 'Ano inválido'),
  /** Segmento (Infantil, Fundamental I…); '' = sem segmento. */
  segment_id: z.string(),
  homeroom_teacher_id: z.string(),
})

type ClassFormValues = z.infer<typeof classSchema>

type Unit = { id: string; name: string }
type Teacher = { id: string; name: string }
type Segment = { id: string; name: string }

interface ClassFormProps extends EmbeddedFormProps {
  units: Unit[]
  teachers: Teacher[]
  segments: Segment[]
  /** Anos letivos cadastrados (Cadastros › Anos letivos). */
  years: number[]
  /** Ano letivo sugerido: o que está aberto no menu (nova turma) ou o da turma. */
  defaultYear: number
  /** Turma nova criada de dentro do Mapa: unidade e segmento já escolhidos. */
  defaultUnitId?: string
  defaultSegmentId?: string
  initialData?: {
    id: string
    name: string
    shift: string
    year: number
    active: boolean
    school_unit_id: string
    segment_id: string | null
    homeroom_teacher_id: string | null
  }
}

const selectClassName = cn(
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm',
  'transition-colors outline-none focus-visible:border-ring',
  'disabled:pointer-events-none disabled:opacity-50'
)

export function ClassForm({
  units,
  teachers,
  segments,
  years,
  defaultYear,
  defaultUnitId,
  defaultSegmentId,
  initialData,
  embedded,
  onDone,
  onCancel,
}: ClassFormProps) {
  const yearOptions = years.includes(defaultYear) ? years : [defaultYear, ...years]
  const router = useRouter()
  const isEditing = !!initialData

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClassFormValues>({
    resolver: zodResolver(classSchema),
    defaultValues: {
      school_unit_id: initialData?.school_unit_id ?? defaultUnitId ?? '',
      name: initialData?.name ?? '',
      shift: (initialData?.shift as ClassFormValues['shift']) ?? undefined,
      year: initialData?.year ?? defaultYear,
      segment_id: initialData?.segment_id ?? defaultSegmentId ?? '',
      homeroom_teacher_id: initialData?.homeroom_teacher_id ?? '',
    },
  })

  async function onSubmit(values: ClassFormValues) {
    const result = isEditing
      ? await updateClass(initialData.id, values)
      : await createClass(values)

    if (!result.success) {
      toast.error(result.error ?? 'Erro ao salvar turma.')
      return
    }

    toast.success(isEditing ? 'Turma atualizada!' : 'Turma criada!')
    const id = isEditing ? initialData.id : (result as { id?: string }).id
    if (onDone) onDone(id)
    else if (!isEditing && id) router.push(`/dashboard/cadastros/turmas/${id}?passo=2`)
    else router.push('/dashboard/cadastros?tipo=turmas')
  }

  return (
    <FormShell embedded={embedded}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Unidade Escolar */}
          <div className="space-y-1.5">
            <Label htmlFor="school_unit_id">Unidade Escolar *</Label>
            <select
              id="school_unit_id"
              className={selectClassName}
              {...register('school_unit_id')}
            >
              <option value="">Selecione uma unidade…</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
            {errors.school_unit_id && (
              <p className="text-xs text-red-500">{errors.school_unit_id.message}</p>
            )}
          </div>

          {/* Segmento */}
          <div className="space-y-1.5">
            <Label htmlFor="segment_id">Segmento</Label>
            <select id="segment_id" className={selectClassName} {...register('segment_id')}>
              <option value="">Sem segmento</option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Nome */}
          <div className="space-y-1.5">
            <Label htmlFor="name">Nome *</Label>
            <Input
              id="name"
              placeholder="Ex: 5º Ano A, 3EM B"
              {...register('name')}
            />
            {errors.name && (
              <p className="text-xs text-red-500">{errors.name.message}</p>
            )}
          </div>

          {/* Turno */}
          <div className="space-y-1.5">
            <Label htmlFor="shift">Turno *</Label>
            <select
              id="shift"
              className={selectClassName}
              {...register('shift')}
            >
              <option value="">Selecione um turno…</option>
              {SHIFT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {errors.shift && (
              <p className="text-xs text-red-500">{errors.shift.message}</p>
            )}
          </div>

          {/* Ano */}
          <div className="space-y-1.5">
            <Label htmlFor="year">Ano letivo *</Label>
            <select
              id="year"
              className={selectClassName}
              {...register('year', { setValueAs: (v) => Number(v) })}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate">
              Para abrir um ano novo, use Cadastros › Anos letivos (dá para copiar as turmas do ano anterior).
            </p>
            {errors.year && (
              <p className="text-xs text-red-500">{errors.year.message}</p>
            )}
          </div>

          {/* Professora regente */}
          <div className="space-y-1.5">
            <Label htmlFor="homeroom_teacher_id">Professora regente</Label>
            <select
              id="homeroom_teacher_id"
              className={selectClassName}
              {...register('homeroom_teacher_id')}
            >
              <option value="">Nenhuma</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate">
              Conduz as rotinas da grade da turma (ex.: leitura em voz alta, higienização no
              Infantil). Nesses horários ela fica ocupada e o gerador não lhe dá aula em outra turma.
            </p>
          </div>

          {/* Botões */}
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => (onCancel ? onCancel() : router.push('/dashboard/cadastros?tipo=turmas'))}
              className="cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-navy hover:bg-navy-light text-white cursor-pointer"
            >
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
