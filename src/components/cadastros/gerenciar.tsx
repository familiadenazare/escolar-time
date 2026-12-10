'use client'

import { useCallback, useMemo, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronRight, LayoutGrid, List, ListChecks, Pencil, Plus, Power, Search, Table2, UserCircle } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Drawer } from '@/components/ui/drawer'
import { UnitForm } from '@/components/units/unit-form'
import { SegmentForm } from '@/components/segments/segment-form'
import { ClassForm } from '@/components/classes/class-form'
import { SubjectForm } from '@/components/subjects/subject-form'
import { TeacherForm } from '@/components/teachers/teacher-form'
import { toggleUnitStatus } from '@/app/(dashboard)/dashboard/units/actions'
import { toggleSegmentStatus } from '@/app/(dashboard)/dashboard/segments/actions'
import { toggleClassStatus } from '@/app/(dashboard)/dashboard/classes/actions'
import { toggleSubjectStatus } from '@/app/(dashboard)/dashboard/subjects/actions'
import { toggleTeacherStatus } from '@/app/(dashboard)/dashboard/teachers/actions'
import type { Counts, EntityType, Item } from '@/lib/cadastros-data'
import { cn } from '@/lib/utils'

type Named = { id: string; name: string }

type Filters = { unidade: string; segmento: string; turno: string; inativos: boolean; ordem: string }

type DrawerState = { mode: 'novo' } | { mode: 'editar'; id: string } | null

/** Hierarquia dos cadastros, na ordem em que um depende do outro. */
const ENTITIES: { key: EntityType; label: string; singular: string; color: string; article: 'a' | 'o' }[] = [
  { key: 'anos', label: 'Anos letivos', singular: 'Ano letivo', color: '#D6A542', article: 'o' },
  { key: 'unidades', label: 'Unidades', singular: 'Unidade', color: '#048BA8', article: 'a' },
  { key: 'segmentos', label: 'Segmentos', singular: 'Segmento', color: '#27805A', article: 'o' },
  { key: 'turmas', label: 'Turmas', singular: 'Turma', color: '#212F5C', article: 'a' },
  { key: 'disciplinas', label: 'Disciplinas', singular: 'Disciplina', color: '#8A2BE2', article: 'a' },
  { key: 'professores', label: 'Professores', singular: 'Professor', color: '#E9573F', article: 'o' },
]

const SHIFTS = [
  ['MORNING', 'Matutino'],
  ['AFTERNOON', 'Vespertino'],
  ['EVENING', 'Noturno'],
] as const

const TOGGLE: Record<Exclude<EntityType, 'anos'>, (id: string) => Promise<{ success: boolean; error?: string }>> = {
  unidades: toggleUnitStatus,
  segmentos: toggleSegmentStatus,
  turmas: toggleClassStatus,
  disciplinas: toggleSubjectStatus,
  professores: toggleTeacherStatus,
}

const VIEW_KEY = 'cadastros-visao'
type View = 'cards' | 'lista'
const viewListeners = new Set<() => void>()
const subscribeView = (l: () => void) => {
  viewListeners.add(l)
  return () => {
    viewListeners.delete(l)
  }
}
/** Visualização escolhida (cards ou lista), lembrada no navegador. */
function getViewSnapshot(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'lista' ? 'lista' : 'cards'
  } catch {
    return 'cards'
  }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase() || '?'
}

export function Gerenciar({
  tipo,
  items,
  counts,
  year,
  years,
  yearsCount,
  units,
  segments,
  teachers,
  subjects,
  filters,
  drawer,
  children,
}: {
  tipo: EntityType
  items: Item[]
  counts: Counts
  year: number
  years: number[]
  yearsCount: number
  units: Named[]
  segments: (Named & { code: string; color: string })[]
  teachers: Named[]
  subjects: (Named & { color: string })[]
  filters: Filters
  drawer: DrawerState
  /** Conteúdo do tipo "anos" (vem do servidor). */
  children?: ReactNode
}) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const view = useSyncExternalStore(subscribeView, getViewSnapshot, () => 'cards' as View)

  function changeView(v: View) {
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
    viewListeners.forEach((l) => l())
  }

  /** Troca parâmetros da URL mantendo os demais (filtros viram link compartilhável). */
  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === '') next.delete(k)
        else next.set(k, v)
      }
      router.replace(`${pathname}?${next.toString()}`, { scroll: false })
    },
    [router, pathname, searchParams],
  )

  const closeDrawer = useCallback(() => setParams({ novo: null, editar: null }), [setParams])

  function onSaved() {
    closeDrawer()
    router.refresh()
  }

  const entity = ENTITIES.find((e) => e.key === tipo)!
  const hasFilter = {
    unidade: tipo === 'turmas' || tipo === 'disciplinas' || tipo === 'professores' || tipo === 'segmentos',
    segmento: tipo === 'turmas' || tipo === 'disciplinas' || tipo === 'professores' || tipo === 'unidades',
    turno: tipo === 'turmas',
  }

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    let list = items.filter((it) => {
      if (!filters.inativos && !it.active) return false
      if (filters.unidade && !it.unit_ids.includes(filters.unidade)) return false
      if (filters.segmento && !it.segment_ids.includes(filters.segmento)) return false
      if (filters.turno && it.shift !== filters.turno) return false
      if (term) {
        const hay = `${it.name} ${it.code ?? ''} ${it.sub} ${it.tags.join(' ')}`.toLowerCase()
        if (!hay.includes(term)) return false
      }
      return true
    })
    const ordem = filters.ordem || (tipo === 'segmentos' ? 'ordem' : 'az')
    list = [...list]
    if (ordem === 'az') list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
    if (ordem === 'za') list.sort((a, b) => b.name.localeCompare(a.name, 'pt-BR', { numeric: true }))
    if (ordem === 'recentes') list.sort((a, b) => b.created_at.localeCompare(a.created_at))
    if (ordem === 'pendencias') list.sort((a, b) => Number(!!b.warn) - Number(!!a.warn))
    if (ordem === 'ordem') list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    // Inativos sempre no fim.
    list.sort((a, b) => Number(!a.active) - Number(!b.active))
    return list
  }, [items, filters, q, tipo])


  // Turmas agrupadas por segmento (na ordem dos segmentos); os demais tipos, numa lista só.
  const groups = useMemo(() => {
    if (tipo !== 'turmas') return [{ key: 'all', label: null as string | null, color: null as string | null, items: filtered }]
    const out = segments
      .map((sg) => ({ key: sg.id, label: sg.name as string | null, color: sg.color as string | null, items: filtered.filter((it) => it.segment_ids[0] === sg.id) }))
      .filter((g) => g.items.length > 0)
    const none = filtered.filter((it) => !it.segment_ids[0] || !segments.some((sg) => sg.id === it.segment_ids[0]))
    if (none.length) out.push({ key: 'none', label: 'Sem segmento', color: '#B7791F', items: none })
    return out
  }, [tipo, filtered, segments])

  function toggle(it: Item) {
    if (tipo === 'anos') return
    setBusyId(it.id)
    startTransition(async () => {
      const r = await TOGGLE[tipo](it.id)
      setBusyId(null)
      if (!r.success) toast.error(r.error ?? 'Não foi possível alterar.')
      else {
        toast.success(it.active ? `${it.name} desativad${entity.article}.` : `${it.name} ativad${entity.article}.`)
        router.refresh()
      }
    })
  }

  const editing = drawer?.mode === 'editar' ? items.find((i) => i.id === drawer.id) : undefined
  const columns = items[0] ? Object.keys(items[0].cols) : []
  const inactiveCount = items.filter((i) => !i.active).length

  return (
    <div className="space-y-5">
      {/* Hierarquia */}
      <nav aria-label="Tipos de cadastro" className="-mx-1 flex items-stretch gap-1.5 overflow-x-auto px-1 pb-1">
        {ENTITIES.map((e, i) => {
          const c = e.key === 'anos' ? null : counts[e.key]
          const on = e.key === tipo
          return (
            <div key={e.key} className="flex items-center gap-1.5">
              <Link
                href={`/dashboard/cadastros?tipo=${e.key}`}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'block min-w-[118px] rounded-xl border bg-white px-3 py-2 text-xs transition hover:-translate-y-0.5 hover:shadow-md',
                  on ? 'border-marinho shadow-md ring-1 ring-marinho/20' : 'border-areia-escura',
                )}
                style={{ borderTopWidth: 4, borderTopColor: e.color }}
              >
                <b className="block text-[13px] text-marinho">{e.label}</b>
                <span className="text-cinza">
                  {e.key === 'anos'
                    ? `${yearsCount} · ${year} aberto`
                    : e.key === 'turmas'
                      ? `${c!.total - c!.inactive} em ${year}`
                      : `${c!.total - c!.inactive} ativ${e.article === 'a' ? 'as' : 'os'}${c!.inactive ? ` · ${c!.inactive} inativ${e.article === 'a' ? 'as' : 'os'}` : ''}`}
                </span>
              </Link>
              {i < ENTITIES.length - 1 && <ChevronRight className="h-4 w-4 shrink-0 text-cinza/60" aria-hidden />}
            </div>
          )
        })}
      </nav>

      {tipo === 'anos' ? (
        children
      ) : (
        <>
          {/* Barra de ferramentas */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-cinza" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Buscar ${entity.singular.toLowerCase()}…`}
                aria-label="Buscar"
                className="input min-h-9 w-56 pl-9"
              />
            </label>
            {hasFilter.unidade && (
              <select
                aria-label="Unidade"
                value={filters.unidade}
                onChange={(e) => setParams({ unidade: e.target.value })}
                className="input min-h-9 w-auto"
              >
                <option value="">Todas as unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}
            {hasFilter.segmento && (
              <select
                aria-label="Segmento"
                value={filters.segmento}
                onChange={(e) => setParams({ segmento: e.target.value })}
                className="input min-h-9 w-auto"
              >
                <option value="">Todos os segmentos</option>
                {segments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {hasFilter.turno && (
              <select
                aria-label="Turno"
                value={filters.turno}
                onChange={(e) => setParams({ turno: e.target.value })}
                className="input min-h-9 w-auto"
              >
                <option value="">Todos os turnos</option>
                {SHIFTS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Ordenar"
              value={filters.ordem || (tipo === 'segmentos' ? 'ordem' : 'az')}
              onChange={(e) => setParams({ ordem: e.target.value })}
              className="input min-h-9 w-auto"
            >
              {tipo === 'segmentos' && <option value="ordem">Ordem do cadastro</option>}
              <option value="az">A → Z</option>
              <option value="za">Z → A</option>
              <option value="recentes">Mais recentes</option>
              {(tipo === 'turmas' || tipo === 'disciplinas' || tipo === 'professores') && (
                <option value="pendencias">Pendências primeiro</option>
              )}
            </select>
            {inactiveCount > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-cinza">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-marinho"
                  checked={filters.inativos}
                  onChange={(e) => setParams({ inativos: e.target.checked ? '1' : null })}
                />
                mostrar {inactiveCount} inativ{entity.article === 'a' ? 'as' : 'os'}
              </label>
            )}
            <div className="ml-auto flex items-center gap-2">
              <div className="inline-flex overflow-hidden rounded-lg border border-areia-escura bg-white" role="group" aria-label="Visualização">
                <button
                  className={cn('grid h-9 w-9 cursor-pointer place-items-center', view === 'cards' ? 'bg-marinho text-white' : 'text-cinza hover:bg-areia')}
                  onClick={() => changeView('cards')}
                  aria-pressed={view === 'cards'}
                  title="Cards"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  className={cn('grid h-9 w-9 cursor-pointer place-items-center', view === 'lista' ? 'bg-marinho text-white' : 'text-cinza hover:bg-areia')}
                  onClick={() => changeView('lista')}
                  aria-pressed={view === 'lista'}
                  title="Lista"
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
              {canEdit && (
                <button className="btn-gold min-h-9 px-3" onClick={() => setParams({ novo: '1', editar: null })}>
                  <Plus className="h-4 w-4" /> {entity.article === 'a' ? 'Nova' : 'Novo'} {entity.singular.toLowerCase()}
                </button>
              )}
            </div>
          </div>

          <p className="text-xs text-cinza">
            {filtered.length === items.length
              ? `${items.length} ${items.length === 1 ? entity.singular.toLowerCase() : entity.label.toLowerCase()}`
              : `${filtered.length} de ${items.length}`}
            {(filters.unidade || filters.segmento || filters.turno || q) && (
              <>
                {' · '}
                <button
                  className="cursor-pointer underline"
                  onClick={() => {
                    setQ('')
                    setParams({ unidade: null, segmento: null, turno: null })
                  }}
                >
                  limpar filtros
                </button>
              </>
            )}
          </p>

          {filtered.length === 0 ? (
            <div className="card py-12 text-center text-sm text-cinza" role="status">
              {items.length === 0
                ? tipo === 'turmas'
                  ? (
                    <>
                      Nenhuma turma em {year}.{' '}
                      <Link href="/dashboard/cadastros?tipo=anos" className="font-semibold text-marinho underline">
                        Copiar as turmas de outro ano
                      </Link>
                    </>
                  )
                  : `Nenhum registro em ${entity.label.toLowerCase()}.`
                : 'Nada encontrado com esses filtros.'}
            </div>
          ) : view === 'cards' ? (
            <div className="space-y-6">
              {groups.map((grp) => (
                <section key={grp.key} className="space-y-2.5">
                  {grp.label && <GroupHeader label={grp.label} color={grp.color} count={grp.items.length} />}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {grp.items.map((it) => (
                <article
                  key={it.id}
                  className={cn('card flex flex-col gap-2 border-t-4 p-3.5', !it.active && 'opacity-55')}
                  style={{ borderTopColor: it.color ?? '#5D6678' }}
                >
                  <div className="flex items-start gap-2.5">
                    {tipo === 'professores' && (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-marinho text-xs font-bold text-white">
                        {initials(it.name)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[15px] font-semibold text-marinho">
                        {it.name}
                        {it.code && <span className="ml-1.5 text-xs font-medium text-cinza">{it.code}</span>}
                      </h3>
                      <p className="text-xs text-cinza">{it.sub}</p>
                    </div>
                  </div>
                  {it.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {it.tags.map((t) => (
                        <span key={t} className="chip px-2 py-0 text-[11px]">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  {it.warn && (
                    <span className="inline-flex w-fit items-center rounded-md bg-dourado/20 px-2 py-0.5 text-[11px] font-semibold text-dourado-escuro ring-1 ring-dourado/40 ring-inset">
                      {it.warn}
                    </span>
                  )}
                  {!it.active && <span className="chip w-fit px-2 py-0 text-[11px]">inativ{entity.article === 'a' ? 'a' : 'o'}</span>}
                  <div className="mt-auto flex items-center gap-1 pt-1">
                    {it.href && (
                      <Link href={it.href} className="btn-ghost min-h-8 gap-1.5 px-2 text-xs">
                        {tipo === 'turmas' ? <ListChecks className="h-4 w-4" /> : tipo === 'segmentos' ? <Table2 className="h-4 w-4" /> : <UserCircle className="h-4 w-4" />}
                        {tipo === 'turmas' ? 'Montar' : tipo === 'segmentos' ? 'Matriz' : 'Ficha'}
                      </Link>
                    )}
                    {canEdit && (
                      <>
                        <button
                          className="btn-ghost min-h-8 gap-1.5 px-2 text-xs"
                          onClick={() => setParams({ editar: it.id, novo: null })}
                        >
                          <Pencil className="h-4 w-4" /> Editar
                        </button>
                        <button
                          className={cn('btn-ghost ml-auto min-h-8 px-2 text-xs', it.active ? 'text-cinza hover:text-vermelho' : 'text-verde')}
                          disabled={pending && busyId === it.id}
                          onClick={() => toggle(it)}
                          title={it.active ? 'Desativar' : 'Ativar'}
                        >
                          <Power className="h-4 w-4" />
                          <span className="sr-only">{it.active ? 'Desativar' : 'Ativar'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-areia-escura bg-white">
              <table className="tabela tabela-compacta">
                <thead>
                  <tr>
                    <th>Nome</th>
                    {columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                    <th>Situação</th>
                    {canEdit && <th className="text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((grp) => [
                    grp.label ? (
                      <tr key={`h-${grp.key}`}>
                        <td colSpan={columns.length + 3} className="bg-areia/70 py-1.5">
                          <GroupHeader label={grp.label} color={grp.color} count={grp.items.length} small />
                        </td>
                      </tr>
                    ) : null,
                    ...grp.items.map((it) => (
                    <tr key={it.id} className={cn(!it.active && 'opacity-55')}>
                      <td>
                        <span className="flex items-center gap-2">
                          <i className="inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: it.color ?? '#5D6678' }} aria-hidden />
                          {it.href ? (
                            <Link href={it.href} className="font-semibold text-marinho hover:underline">
                              {it.name}
                            </Link>
                          ) : (
                            <span className="font-semibold text-marinho">{it.name}</span>
                          )}
                        </span>
                        {it.warn && <span className="mt-0.5 block text-[11px] font-semibold text-dourado-escuro">{it.warn}</span>}
                      </td>
                      {columns.map((c) => (
                        <td key={c} className="text-cinza">
                          {it.cols[c]}
                        </td>
                      ))}
                      <td>
                        <span className={cn('chip px-2 py-0 text-[11px]', it.active && 'bg-verde/10 text-verde')}>
                          {it.active ? `ativ${entity.article === 'a' ? 'a' : 'o'}` : `inativ${entity.article === 'a' ? 'a' : 'o'}`}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="text-right whitespace-nowrap">
                          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setParams({ editar: it.id, novo: null })}>
                            <Pencil className="h-4 w-4" />
                            <span className="sr-only">Editar</span>
                          </button>
                          <button
                            className={cn('btn-ghost min-h-8 px-2 text-xs', it.active ? 'text-cinza hover:text-vermelho' : 'text-verde')}
                            disabled={pending && busyId === it.id}
                            onClick={() => toggle(it)}
                          >
                            <Power className="h-4 w-4" />
                            <span className="sr-only">{it.active ? 'Desativar' : 'Ativar'}</span>
                          </button>
                        </td>
                      )}
                    </tr>
                    )),
                  ])}
                </tbody>
              </table>
            </div>
          )}

          {canEdit && drawer && (drawer.mode === 'novo' || editing) && (
            <Drawer
              open
              title={drawer.mode === 'novo' ? `${entity.article === 'a' ? 'Nova' : 'Novo'} ${entity.singular.toLowerCase()}` : `Editar ${entity.singular.toLowerCase()}`}
              subtitle={editing?.name}
              onClose={closeDrawer}
            >
              {tipo === 'unidades' && (
                <UnitForm
                  embedded
                  onDone={onSaved}
                  onCancel={closeDrawer}
                  initialData={editing?.raw as Parameters<typeof UnitForm>[0]['initialData']}
                />
              )}
              {tipo === 'segmentos' && (
                <SegmentForm
                  embedded
                  onDone={onSaved}
                  onCancel={closeDrawer}
                  nextOrder={items.reduce((m, i) => Math.max(m, i.sort_order ?? 0), 0) + 1}
                  initialData={editing?.raw as Parameters<typeof SegmentForm>[0]['initialData']}
                />
              )}
              {tipo === 'turmas' && (
                <ClassForm
                  embedded
                  onDone={(id) => {
                    // Turma nova: segue direto para a montagem (grade, disciplinas, professores).
                    if (drawer?.mode === 'novo' && id) router.push(`/dashboard/cadastros/turmas/${id}?passo=2`)
                    else onSaved()
                  }}
                  onCancel={closeDrawer}
                  units={units}
                  segments={segments}
                  teachers={teachers}
                  years={years}
                  defaultYear={year}
                  initialData={editing?.raw as Parameters<typeof ClassForm>[0]['initialData']}
                />
              )}
              {tipo === 'disciplinas' && (
                <SubjectForm
                  embedded
                  onDone={onSaved}
                  onCancel={closeDrawer}
                  initialData={editing?.raw as Parameters<typeof SubjectForm>[0]['initialData']}
                />
              )}
              {tipo === 'professores' && (
                <TeacherForm
                  embedded
                  onDone={onSaved}
                  onCancel={closeDrawer}
                  subjects={subjects}
                  initialData={editing?.raw as Parameters<typeof TeacherForm>[0]['initialData']}
                />
              )}
            </Drawer>
          )}
        </>
      )}
    </div>
  )
}

/** Título de um grupo (segmento) na lista de turmas. */
function GroupHeader({ label, color, count, small }: { label: string; color: string | null; count: number; small?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn('inline-block rounded-full', small ? 'h-3 w-1' : 'h-5 w-1.5')} style={{ background: color ?? '#5D6678' }} />
      <h3 className={cn('font-semibold text-marinho', small ? 'text-xs' : 'text-sm')}>{label}</h3>
      <span className="text-xs text-cinza">{count} turma{count === 1 ? '' : 's'}</span>
    </div>
  )
}
