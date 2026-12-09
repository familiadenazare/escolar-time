'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { selectAcademicYear } from '@/app/(dashboard)/dashboard/years/actions'
import { YEAR_STATUS_LABELS, type AcademicYear } from '@/lib/academic-year-shared'
import { cn } from '@/lib/utils'

/**
 * Seletor do ano letivo (menu lateral e barra do celular). Trocar o ano grava a
 * escolha no cookie e recarrega a página: turmas, atribuições, grades e
 * horários passam a mostrar o ano escolhido.
 */
export function YearSwitcher({
  year,
  years,
  variant,
}: {
  year: number
  years: AcademicYear[]
  variant: 'dark' | 'light'
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const options: AcademicYear[] = years.some((y) => y.year === year)
    ? years
    : [{ year, status: 'EM_CURSO', copied_from: null }, ...years]
  const current = options.find((y) => y.year === year)

  function change(value: string) {
    const next = Number(value)
    startTransition(async () => {
      const result = await selectAcademicYear(next)
      if (!result.success) {
        toast.error(result.error ?? 'Não foi possível trocar o ano.')
        return
      }
      router.refresh()
    })
  }

  if (variant === 'light') {
    return (
      <label className="flex shrink-0 items-center gap-1.5 text-xs text-cinza">
        <span className="sr-only">Ano letivo</span>
        <select
          value={year}
          disabled={pending}
          onChange={(e) => change(e.target.value)}
          className="min-h-9 cursor-pointer rounded-lg border border-areia-escura bg-white px-2.5 text-sm font-semibold text-marinho"
        >
          {options.map((y) => (
            <option key={y.year} value={y.year}>
              {y.year}
            </option>
          ))}
        </select>
      </label>
    )
  }

  return (
    <label className={cn('block rounded-lg border border-white/15 bg-white/8 px-3 py-2', pending && 'opacity-70')}>
      <span className="block text-[10.5px] font-semibold tracking-[0.14em] text-dourado-claro/80 uppercase">
        Ano letivo
      </span>
      <span className="mt-0.5 flex items-center justify-between gap-2">
        <select
          value={year}
          disabled={pending}
          onChange={(e) => change(e.target.value)}
          aria-label="Ano letivo"
          className="-ml-0.5 cursor-pointer appearance-none bg-transparent pr-5 text-lg font-semibold text-white outline-none [&>option]:text-marinho"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%23F1D99D'%3E%3Cpath d='M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z'/%3E%3C/svg%3E\")",
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'right center',
            backgroundSize: '16px',
          }}
        >
          {options.map((y) => (
            <option key={y.year} value={y.year}>
              {y.year}
            </option>
          ))}
        </select>
        {current && (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-semibold',
              current.status === 'EM_CURSO' && 'bg-verde/25 text-white',
              current.status === 'PLANEJAMENTO' && 'bg-dourado text-marinho-escuro',
              current.status === 'ENCERRADO' && 'bg-white/15 text-white/80',
            )}
          >
            {YEAR_STATUS_LABELS[current.status]}
          </span>
        )}
      </span>
    </label>
  )
}
