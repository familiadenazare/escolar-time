'use client'

import { useRouter } from 'next/navigation'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormShell, type EmbeddedFormProps } from '@/components/ui/form-shell'
import { createSegment, updateSegment } from '@/app/(dashboard)/dashboard/segments/actions'

const PALETTE = ['#27805A', '#D6A542', '#048BA8', '#212F5C', '#8A2BE2', '#E9573F', '#B23B43', '#5D6678']

const segmentSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres').max(60, 'Nome muito longo'),
  code: z
    .string()
    .trim()
    .min(1, 'Informe a sigla')
    .max(10, 'Sigla muito longa')
    .transform((s) => s.toUpperCase()),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Selecione uma cor'),
  sort_order: z.number().int().min(0).max(999),
})

type Values = z.infer<typeof segmentSchema>

interface SegmentFormProps extends EmbeddedFormProps {
  initialData?: { id: string; name: string; code: string; color: string; sort_order: number }
  /** Sugestão de ordem para um segmento novo (último + 1). */
  nextOrder?: number
}

export function SegmentForm({ initialData, nextOrder = 1, embedded, onDone, onCancel }: SegmentFormProps) {
  const router = useRouter()
  const isEditing = !!initialData
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(segmentSchema),
    defaultValues: {
      name: initialData?.name ?? '',
      code: initialData?.code ?? '',
      color: initialData?.color ?? PALETTE[0],
      sort_order: initialData?.sort_order ?? nextOrder,
    },
  })
  const color = useWatch({ control, name: 'color' })

  async function onSubmit(values: Values) {
    const result = isEditing ? await updateSegment(initialData.id, values) : await createSegment(values)
    if (!result.success) {
      toast.error(result.error ?? 'Erro ao salvar segmento.')
      return
    }
    toast.success(isEditing ? 'Segmento atualizado!' : 'Segmento criado!')
    if (onDone) onDone()
    else router.push('/dashboard/cadastros?tipo=segmentos')
  }

  return (
    <FormShell embedded={embedded}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="seg-name">Nome *</Label>
          <Input id="seg-name" placeholder="Ex: Fundamental I" {...register('name')} />
          {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="seg-code">Sigla *</Label>
            <Input id="seg-code" placeholder="Ex: F1" className="uppercase" {...register('code')} />
            {errors.code && <p className="text-xs text-red-500">{errors.code.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seg-order">Ordem</Label>
            <Input id="seg-order" type="number" min={0} {...register('sort_order', { valueAsNumber: true })} />
            <p className="text-xs text-slate">Do mais novo ao mais velho: Infantil 1, Fund. I 2…</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="seg-color">Cor</Label>
          <div className="flex flex-wrap items-center gap-2">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${c}`}
                aria-pressed={color === c}
                onClick={() => setValue('color', c, { shouldDirty: true })}
                className="h-8 w-8 cursor-pointer rounded-full border-2 transition"
                style={{ background: c, borderColor: color === c ? '#141D38' : 'transparent' }}
              />
            ))}
            <input id="seg-color" type="color" className="h-8 w-10 cursor-pointer rounded border border-areia-escura" {...register('color')} />
          </div>
          {errors.color && <p className="text-xs text-red-500">{errors.color.message}</p>}
        </div>
        <div className="flex gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => (onCancel ? onCancel() : router.push('/dashboard/cadastros?tipo=segmentos'))}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando…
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
