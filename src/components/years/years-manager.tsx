'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Copy, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Modal } from '@/components/ui/modal'
import {
  deleteAcademicYear,
  prepareAcademicYear,
  selectAcademicYear,
  setAcademicYearStatus,
} from '@/app/(dashboard)/dashboard/years/actions'
import { YEAR_STATUS_CHIP, YEAR_STATUS_LABELS, type YearStatus } from '@/lib/academic-year-shared'
import { cn } from '@/lib/utils'

export type YearSummary = {
  year: number
  status: YearStatus
  copied_from: number | null
  classes: number
  subjects: number
  assignments: number
  grids: number
  schedules: number
}

export type YearClass = {
  id: string
  name: string
  year: number
  active: boolean
  shift: string | null
  unit_name: string
}

const SHIFT_LABELS: Record<string, string> = { MORNING: 'Matutino', AFTERNOON: 'Vespertino', EVENING: 'Noturno' }

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function StatusChip({ status }: { status: YearStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        YEAR_STATUS_CHIP[status],
      )}
    >
      {YEAR_STATUS_LABELS[status]}
    </span>
  )
}

export function YearsManager({
  years,
  classes,
  selectedYear,
  embedded,
}: {
  years: YearSummary[]
  classes: YearClass[]
  selectedYear: number
  /** Dentro de Cadastros › Gerenciar: sem o título da página. */
  embedded?: boolean
}) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busyYear, setBusyYear] = useState<number | null>(null)
  const [prepareOpen, setPrepareOpen] = useState(false)

  function run(year: number, fn: () => Promise<{ success: boolean; error?: string }>, ok: string, then?: () => void) {
    setBusyYear(year)
    startTransition(async () => {
      const result = await fn()
      setBusyYear(null)
      if (!result.success) {
        toast.error(result.error ?? 'Não foi possível concluir.')
        return
      }
      toast.success(ok)
      then?.()
      router.refresh()
    })
  }

  function open(year: number) {
    run(year, () => selectAcademicYear(year), `Abrindo ${year}.`, () => router.push('/dashboard/cadastros?tipo=turmas'))
  }

  function setStatus(y: YearSummary, status: YearStatus) {
    const current = years.find((x) => x.status === 'EM_CURSO' && x.year !== y.year)
    const msg =
      status === 'EM_CURSO'
        ? `Marcar ${y.year} como o ano em curso? Ele passa a abrir por padrão para todos${current ? ` e ${current.year} fica encerrado` : ''}.`
        : status === 'ENCERRADO'
          ? `Encerrar ${y.year}? Os dados continuam disponíveis para consulta no seletor de ano.`
          : `Voltar ${y.year} para planejamento?`
    if (!window.confirm(msg)) return
    run(y.year, () => setAcademicYearStatus(y.year, status), `${y.year}: ${YEAR_STATUS_LABELS[status].toLowerCase()}.`)
  }

  function remove(y: YearSummary) {
    if (
      !window.confirm(
        `Excluir o ano letivo de ${y.year}? Apaga ${plural(y.classes, 'turma', 'turmas')} com disciplinas, atribuições e grades copiadas. Não dá para desfazer.`,
      )
    )
      return
    run(y.year, () => deleteAcademicYear(y.year), `${y.year} excluído.`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {!embedded && <h1 className="page-title">Anos letivos</h1>}
          <p className="mt-1 text-sm text-cinza">
            Turmas, disciplinas, atribuições, grades e horários ficam guardados ano a ano. Para começar o próximo
            ano, copie a estrutura do ano atual e ajuste o que mudar.
          </p>
        </div>
        {canEdit && (
          <button className="btn-gold" onClick={() => setPrepareOpen(true)}>
            <CalendarPlus className="h-4 w-4" /> Preparar novo ano
          </button>
        )}
      </div>

      {years.length === 0 ? (
        <div className="card py-10 text-center text-sm text-cinza">Nenhum ano letivo ainda.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {years.map((y) => {
            const busy = pending && busyYear === y.year
            const isSelected = y.year === selectedYear
            return (
              <div key={y.year} className={cn('card flex flex-col gap-4', isSelected && 'border-marinho ring-1 ring-marinho/20')}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="page-title text-4xl sm:text-4xl">{y.year}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-cinza">
                      <StatusChip status={y.status} />
                      {y.copied_from && (
                        <span className="inline-flex items-center gap-1">
                          <Copy className="h-3 w-3" /> copiado de {y.copied_from}
                        </span>
                      )}
                      {isSelected && <span className="font-semibold text-marinho">· aberto agora</span>}
                    </div>
                  </div>
                  {busy && <Loader2 className="h-5 w-5 animate-spin text-cinza" />}
                </div>

                <dl className="grid grid-cols-5 gap-2 rounded-lg bg-areia p-3 text-center">
                  {(
                    [
                      ['Turmas', y.classes],
                      ['Disciplinas', y.subjects],
                      ['Atribuições', y.assignments],
                      ['Grades', y.grids],
                      ['Horários', y.schedules],
                    ] as const
                  ).map(([label, n]) => (
                    <div key={label} className="min-w-0">
                      <dt className="truncate text-[10.5px] text-cinza">{label}</dt>
                      <dd className="text-lg font-semibold tabular-nums text-marinho">{n}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-auto flex flex-wrap gap-2">
                  {!isSelected && (
                    <button className="btn-primary min-h-9 px-3" disabled={pending} onClick={() => open(y.year)}>
                      Abrir {y.year}
                    </button>
                  )}
                  {canEdit && y.status !== 'EM_CURSO' && (
                    <button className="btn-outline min-h-9 px-3" disabled={pending} onClick={() => setStatus(y, 'EM_CURSO')}>
                      Marcar como em curso
                    </button>
                  )}
                  {canEdit && y.status === 'EM_CURSO' && (
                    <button className="btn-outline min-h-9 px-3" disabled={pending} onClick={() => setStatus(y, 'ENCERRADO')}>
                      Encerrar
                    </button>
                  )}
                  {canEdit && y.status === 'PLANEJAMENTO' && y.schedules === 0 && (
                    <button
                      className="btn-ghost min-h-9 px-3 text-vermelho hover:bg-vermelho/10"
                      disabled={pending}
                      onClick={() => remove(y)}
                    >
                      Excluir
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {canEdit && (
        <PrepareYearModal
          open={prepareOpen}
          onClose={() => setPrepareOpen(false)}
          years={years}
          classes={classes}
          selectedYear={selectedYear}
        />
      )}
    </div>
  )
}

function PrepareYearModal({
  open,
  onClose,
  years,
  classes,
  selectedYear,
}: {
  open: boolean
  onClose: () => void
  years: YearSummary[]
  classes: YearClass[]
  selectedYear: number
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const sourceOptions = years.filter((y) => y.classes > 0)
  const maxYear = years.reduce((m, y) => Math.max(m, y.year), new Date().getFullYear() - 1)
  const defaultSource =
    sourceOptions.find((y) => y.year === selectedYear)?.year ??
    sourceOptions.find((y) => y.status === 'EM_CURSO')?.year ??
    sourceOptions[0]?.year ??
    null

  const [year, setYear] = useState(maxYear + 1)
  const [sourceYear, setSourceYear] = useState<number | null>(defaultSource)
  const [copySubjects, setCopySubjects] = useState(true)
  const [copyTeachers, setCopyTeachers] = useState(true)
  const [copyHomeroom, setCopyHomeroom] = useState(true)
  const [copyGrids, setCopyGrids] = useState(true)
  const sourceClasses = useMemo(() => classes.filter((c) => c.year === sourceYear), [classes, sourceYear])
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set(classes.filter((c) => !c.active).map((c) => c.id)))

  const selectedIds = sourceClasses.filter((c) => !unchecked.has(c.id)).map((c) => c.id)
  const byUnit = useMemo(() => {
    const map = new Map<string, YearClass[]>()
    for (const c of sourceClasses) {
      const list = map.get(c.unit_name) ?? []
      list.push(c)
      map.set(c.unit_name, list)
    }
    return [...map.entries()]
  }, [sourceClasses])

  const yearExists = years.find((y) => y.year === year)
  const invalidYear = !Number.isInteger(year) || year < 2000 || year > 2100 || year === sourceYear

  function toggle(id: string) {
    setUnchecked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function setAll(checked: boolean) {
    setUnchecked((prev) => {
      const next = new Set(prev)
      for (const c of sourceClasses) {
        if (checked) next.delete(c.id)
        else next.add(c.id)
      }
      return next
    })
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (invalidYear) return
    startTransition(async () => {
      const result = await prepareAcademicYear({
        year,
        sourceYear,
        classIds: sourceYear === null ? [] : selectedIds,
        copySubjects,
        copyTeachers: copySubjects && copyTeachers,
        copyHomeroom,
        copyGrids,
      })
      if (!result.success) {
        toast.error(result.error ?? 'Não foi possível preparar o ano.')
        return
      }
      if (sourceYear === null) {
        toast.success(`Ano letivo de ${year} criado, sem turmas.`)
      } else {
        const parts = [
          plural(result.classes ?? 0, 'turma', 'turmas'),
          copySubjects && plural(result.subjects ?? 0, 'disciplina', 'disciplinas'),
          copySubjects && copyTeachers && plural(result.assignments ?? 0, 'atribuição', 'atribuições'),
          copyGrids && plural(result.grids ?? 0, 'grade', 'grades'),
        ].filter(Boolean)
        toast.success(
          `${year} preparado a partir de ${sourceYear}: ${parts.join(', ')}.` +
            (result.skipped ? ` ${plural(result.skipped, 'turma já existia', 'turmas já existiam')} e ficou de fora.` : ''),
        )
      }
      onClose()
      router.push('/dashboard/cadastros?tipo=turmas')
      router.refresh()
    })
  }

  return (
    <Modal open={open} title="Preparar ano letivo" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        <p className="text-sm text-cinza">
          Cria o novo ano em planejamento com cópias das turmas escolhidas. O ano de origem não muda: os horários
          gerados e os diários dele continuam como estão.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Novo ano letivo</span>
            <input
              type="number"
              className="input"
              min={2000}
              max={2100}
              value={Number.isNaN(year) ? '' : year}
              onChange={(e) => setYear(Number.parseInt(e.target.value, 10))}
            />
            {yearExists && !invalidYear && (
              <span className="mt-1 block text-xs text-dourado-escuro">
                {year} já existe: só entram as turmas que ainda não estão lá.
              </span>
            )}
          </label>
          <label className="block">
            <span className="label">Copiar de</span>
            <select
              className="input"
              value={sourceYear ?? ''}
              onChange={(e) => setSourceYear(e.target.value === '' ? null : Number(e.target.value))}
            >
              {sourceOptions.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year} ({plural(y.classes, 'turma', 'turmas')})
                </option>
              ))}
              <option value="">Começar vazio</option>
            </select>
          </label>
        </div>

        {sourceYear !== null && (
          <>
            <fieldset className="space-y-2">
              <legend className="label">O que copiar junto com as turmas</legend>
              {(
                [
                  ['Disciplinas e aulas por semana de cada turma', copySubjects, setCopySubjects, false],
                  ['Professores atribuídos (só os ativos)', copySubjects && copyTeachers, setCopyTeachers, !copySubjects],
                  ['Professora regente', copyHomeroom, setCopyHomeroom, false],
                  [`Grade horária de cada turma (vigência ${year}/1)`, copyGrids, setCopyGrids, false],
                ] as const
              ).map(([label, checked, set, disabled]) => (
                <label key={label} className={cn('flex items-center gap-2.5 text-sm text-marinho', disabled && 'opacity-50')}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-marinho"
                    checked={checked}
                    disabled={disabled}
                    onChange={(e) => set(e.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="label mb-0">
                  Turmas de {sourceYear} ({selectedIds.length} de {sourceClasses.length})
                </span>
                <span className="flex gap-1 text-xs">
                  <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => setAll(true)}>
                    Marcar todas
                  </button>
                  <button type="button" className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => setAll(false)}>
                    Desmarcar todas
                  </button>
                </span>
              </div>
              <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg border border-areia-escura p-3">
                {byUnit.map(([unit, list]) => (
                  <div key={unit}>
                    <p className="mb-1.5 text-xs font-semibold tracking-wide text-cinza uppercase">{unit}</p>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {list.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-areia">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-marinho"
                            checked={!unchecked.has(c.id)}
                            onChange={() => toggle(c.id)}
                          />
                          <span className="text-marinho">{c.name}</span>
                          <span className="text-xs text-cinza">
                            {c.shift ? SHIFT_LABELS[c.shift] ?? c.shift : ''}
                            {!c.active && ' · inativa'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-areia-escura pt-4">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={pending || invalidYear || (sourceYear !== null && selectedIds.length === 0)}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {sourceYear === null ? `Criar ${Number.isNaN(year) ? '' : year} vazio` : `Preparar ${Number.isNaN(year) ? '' : year}`}
          </button>
        </div>
      </form>
    </Modal>
  )
}
