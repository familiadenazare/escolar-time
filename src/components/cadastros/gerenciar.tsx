'use client'

import { useCallback, useMemo, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronRight, Clock, LayoutGrid, List, ListChecks, Pencil, Plus, Power, Search, Table2, UserCircle, X } from 'lucide-react'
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
import { linkTeacherSubject, toggleTeacherStatus, unlinkTeacherSubject } from '@/app/(dashboard)/dashboard/teachers/actions'
import { toggleGridStatus } from '@/app/(dashboard)/dashboard/(horarios)/grids/actions'
import type { Counts, EntityType, Item } from '@/lib/cadastros-data'
import { cn } from '@/lib/utils'

type Named = { id: string; name: string }

type Filters = { unidade: string; segmento: string; turno: string; inativos: boolean; ordem: string }

type DrawerState = { mode: 'novo' } | { mode: 'editar'; id: string } | null

/** Sequência dos cadastros, na ordem do trabalho: cada um depende dos anteriores. */
const ENTITIES: { key: EntityType; label: string; singular: string; color: string; article: 'a' | 'o' }[] = [
  { key: 'anos', label: 'Anos letivos', singular: 'Ano letivo', color: '#D6A542', article: 'o' },
  { key: 'unidades', label: 'Unidades', singular: 'Unidade', color: '#048BA8', article: 'a' },
  { key: 'segmentos', label: 'Segmentos', singular: 'Segmento', color: '#27805A', article: 'o' },
  { key: 'disciplinas', label: 'Disciplinas', singular: 'Disciplina', color: '#8A2BE2', article: 'a' },
  { key: 'professores', label: 'Professores', singular: 'Professor', color: '#E9573F', article: 'o' },
  { key: 'turmas', label: 'Turmas', singular: 'Turma', color: '#212F5C', article: 'a' },
  { key: 'grades', label: 'Grades', singular: 'Grade', color: '#0F766E', article: 'a' },
  { key: 'atribuicoes', label: 'Atribuições', singular: 'Atribuição', color: '#B45309', article: 'a' },
]

const SHIFTS = [
  ['MORNING', 'Matutino'],
  ['AFTERNOON', 'Vespertino'],
  ['EVENING', 'Noturno'],
] as const

const TOGGLE: Partial<Record<EntityType, (id: string) => Promise<{ success: boolean; error?: string }>>> = {
  grades: toggleGridStatus,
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
    unidade: tipo !== 'unidades' && tipo !== 'anos',
    segmento: tipo !== 'segmentos' && tipo !== 'anos',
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
    if (tipo !== 'turmas' && tipo !== 'grades' && tipo !== 'atribuicoes')
      return [{ key: 'all', label: null as string | null, color: null as string | null, items: filtered }]
    const out = segments
      .map((sg) => ({ key: sg.id, label: sg.name as string | null, color: sg.color as string | null, items: filtered.filter((it) => it.segment_ids[0] === sg.id) }))
      .filter((g) => g.items.length > 0)
    const none = filtered.filter((it) => !it.segment_ids[0] || !segments.some((sg) => sg.id === it.segment_ids[0]))
    if (none.length) out.push({ key: 'none', label: 'Sem segmento', color: '#B7791F', items: none })
    return out
  }, [tipo, filtered, segments])

  /** Clicar no card: abre a página do item (turma, matriz, grade, atribuições) ou o painel de edição. */
  function openItem(it: Item) {
    const page = tipo === 'turmas' || tipo === 'segmentos' || tipo === 'grades' || tipo === 'atribuicoes'
    if (page && it.href) router.push(it.href)
    else if (canEdit || tipo === 'disciplinas') setParams({ editar: it.id, novo: null })
    else if (it.href) router.push(it.href)
  }

  function toggle(it: Item) {
    const fn = TOGGLE[tipo]
    if (!fn) return
    setBusyId(it.id)
    startTransition(async () => {
      const r = await fn(it.id)
      setBusyId(null)
      if (!r.success) toast.error(r.error ?? 'Não foi possível alterar.')
      else {
        toast.success(it.active ? `${it.name} desativad${entity.article}.` : `${it.name} ativad${entity.article}.`)
        router.refresh()
      }
    })
  }

  const editing = drawer?.mode === 'editar' ? items.find((i) => i.id === drawer.id) : undefined
  // Disciplinas: cards menores, mais por linha.
  const compact = tipo === 'disciplinas'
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
                <b className="block text-[13px] text-marinho">
                  <span className="mr-1 text-cinza">{i + 1}.</span>
                  {e.label}
                </b>
                <span className="text-cinza">
                  {e.key === 'anos'
                    ? `${yearsCount} · ${year} aberto`
                    : e.key === 'atribuicoes'
                      ? c!.inactive
                        ? `${c!.inactive} sem professor`
                        : `${c!.total} completas`
                    : e.key === 'turmas' || e.key === 'grades'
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
          {/* Barra de ferramentas: filtros à esquerda (quebram entre si), ações fixas à direita */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <label className="relative min-w-[160px] flex-1 basis-48">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-cinza" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Buscar ${entity.singular.toLowerCase()}…`}
                aria-label="Buscar"
                className="input min-h-9 w-full pl-9"
              />
            </label>
            {hasFilter.unidade && (
              <select
                aria-label="Unidade"
                value={filters.unidade}
                onChange={(e) => setParams({ unidade: e.target.value })}
                className="input min-h-9 w-44 shrink-0 truncate"
              >
                <option value="">Todas as unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id} title={u.name}>
                    {u.name.split(' - ')[0]}
                  </option>
                ))}
              </select>
            )}
            {hasFilter.segmento && (
              <select
                aria-label="Segmento"
                value={filters.segmento}
                onChange={(e) => setParams({ segmento: e.target.value })}
                className="input min-h-9 w-44 shrink-0 truncate"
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
                className="input min-h-9 w-36 shrink-0"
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
              className="input min-h-9 w-40 shrink-0"
            >
              {tipo === 'segmentos' && <option value="ordem">Ordem do cadastro</option>}
              <option value="az">A → Z</option>
              <option value="za">Z → A</option>
              <option value="recentes">Mais recentes</option>
              {tipo !== 'unidades' && tipo !== 'segmentos' && <option value="pendencias">Pendências primeiro</option>}
            </select>
            {inactiveCount > 0 && (
              <label className="flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-cinza">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-marinho"
                  checked={filters.inativos}
                  onChange={(e) => setParams({ inativos: e.target.checked ? '1' : null })}
                />
                mostrar {inactiveCount} inativ{entity.article === 'a' ? 'as' : 'os'}
              </label>
            )}
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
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
              {canEdit && tipo === 'grades' && (
                <Link className="btn-gold min-h-9 px-3 whitespace-nowrap" href="/dashboard/grids/new">
                  <Plus className="h-4 w-4" /> Nova grade
                </Link>
              )}
              {canEdit && tipo !== 'grades' && tipo !== 'atribuicoes' && (
                <button className="btn-gold min-h-9 px-3 whitespace-nowrap" onClick={() => setParams({ novo: '1', editar: null })}>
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
            <div className={cn('grid gap-3', compact ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5' : 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4')}>
              {grp.items.map((it) => (
                <article
                  key={it.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openItem(it)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') openItem(it)
                  }}
                  className={cn(
                    'card flex cursor-pointer flex-col gap-2 border-t-4 transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-marinho',
                    compact ? 'p-3' : 'p-3.5',
                    !it.active && 'opacity-55',
                  )}
                  style={{ borderTopColor: it.color ?? '#5D6678' }}
                >
                  <div className="flex items-start gap-2.5">
                    {tipo === 'professores' && (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-marinho text-xs font-bold text-white">
                        {initials(it.name)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className={cn('truncate font-semibold text-marinho', compact ? 'text-sm' : 'text-[15px]')}>
                        {it.name}
                        {it.code && <span className="ml-1.5 text-xs font-medium text-cinza">{it.code}</span>}
                      </h3>
                      <p className="text-xs text-cinza">{it.sub}</p>
                    </div>
                  </div>
                  {(it.chips?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {it.chips!.map((c, ci) => (
                        <Chip key={ci} {...c} />
                      ))}
                    </div>
                  )}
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
                  <div className="mt-auto flex items-center gap-1 pt-1" onClick={(e) => e.stopPropagation()}>
                    {it.href && (
                      <Link href={it.href} className="btn-ghost min-h-8 gap-1.5 px-2 text-xs">
                        {ITEM_LINK[tipo]?.icon ?? <UserCircle className="h-4 w-4" />}
                        {tipo === 'grades' && it.noToggle ? 'Criar grade' : (ITEM_LINK[tipo]?.label ?? 'Ficha')}
                      </Link>
                    )}
                    {canEdit && !it.noToggle && tipo !== 'grades' && (
                      <button className="btn-ghost min-h-8 gap-1.5 px-2 text-xs" onClick={() => setParams({ editar: it.id, novo: null })}>
                        <Pencil className="h-4 w-4" /> Editar
                      </button>
                    )}
                    {canEdit && !it.noToggle && TOGGLE[tipo] && (
                      <button
                        className={cn('btn-ghost ml-auto min-h-8 px-2 text-xs', it.active ? 'text-cinza hover:text-vermelho' : 'text-verde')}
                        disabled={pending && busyId === it.id}
                        onClick={() => toggle(it)}
                        title={it.active ? 'Desativar' : 'Ativar'}
                      >
                        <Power className="h-4 w-4" />
                        <span className="sr-only">{it.active ? 'Desativar' : 'Ativar'}</span>
                      </button>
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
                    <tr key={it.id} className={cn('cursor-pointer', !it.active && 'opacity-55')} onClick={() => openItem(it)}>
                      <td>
                        <span className="flex items-center gap-2">
                          <i className="inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: it.color ?? '#5D6678' }} aria-hidden />
                          <span className="font-semibold text-marinho">{it.name}</span>
                        </span>
                        {(it.chips?.length ?? 0) > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {it.chips!.map((c, ci) => (
                              <Chip key={ci} {...c} />
                            ))}
                          </span>
                        )}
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
                        <td className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {!it.noToggle && tipo !== 'grades' && (
                            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setParams({ editar: it.id, novo: null })}>
                              <Pencil className="h-4 w-4" />
                              <span className="sr-only">Editar</span>
                            </button>
                          )}
                          {!it.noToggle && TOGGLE[tipo] && (
                            <button
                              className={cn('btn-ghost min-h-8 px-2 text-xs', it.active ? 'text-cinza hover:text-vermelho' : 'text-verde')}
                              disabled={pending && busyId === it.id}
                              onClick={() => toggle(it)}
                            >
                              <Power className="h-4 w-4" />
                              <span className="sr-only">{it.active ? 'Desativar' : 'Ativar'}</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    )),
                  ])}
                </tbody>
              </table>
            </div>
          )}

          {(canEdit || tipo === 'disciplinas') && drawer && (drawer.mode === 'novo' || editing) && (
            <Drawer
              open
              title={
                drawer.mode === 'novo'
                  ? `${entity.article === 'a' ? 'Nova' : 'Novo'} ${entity.singular.toLowerCase()}`
                  : tipo === 'disciplinas'
                    ? (editing?.name ?? 'Disciplina')
                    : `Editar ${entity.singular.toLowerCase()}`
              }
              subtitle={tipo === 'disciplinas' && editing ? `${editing.code ?? ''} · professores, turmas e dados` : editing?.name}
              onClose={closeDrawer}
            >
              {tipo === 'disciplinas' && editing && (
                <SubjectPanel item={editing} teachers={teachers} canEdit={canEdit} year={year} onChanged={() => router.refresh()} />
              )}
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
              {tipo === 'disciplinas' && canEdit && (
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

/** Etiqueta colorida (disciplina com a cor dela, professor, "disciplina · professor"). */
function Chip({ label, color, warn }: { label: string; color: string | null; warn?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[11px] font-medium',
        warn ? 'border-dourado/50 bg-dourado/15 text-dourado-escuro' : 'border-transparent text-marinho',
      )}
      style={warn ? undefined : { background: tintOf(color, 0.16), borderColor: tintOf(color, 0.45) }}
    >
      {!warn && <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: color ?? '#5D6678' }} aria-hidden />}
      <span className="truncate">{label}</span>
    </span>
  )
}

function tintOf(hex: string | null, a: number) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return `rgba(93, 102, 120, ${a})`
  return `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`
}

/** Link do rodapé do card, por tipo. */
const ITEM_LINK: Partial<Record<EntityType, { label: string; icon: ReactNode }>> = {
  turmas: { label: 'Abrir turma', icon: <ListChecks className="h-4 w-4" /> },
  segmentos: { label: 'Matriz', icon: <Table2 className="h-4 w-4" /> },
  grades: { label: 'Horários', icon: <Clock className="h-4 w-4" /> },
  atribuicoes: { label: 'Abrir turma', icon: <ListChecks className="h-4 w-4" /> },
  professores: { label: 'Ficha', icon: <UserCircle className="h-4 w-4" /> },
}

/** Painel da disciplina: quem pode dar (vínculo), turmas do ano com o professor de cada uma. */
function SubjectPanel({
  item,
  teachers,
  canEdit,
  year,
  onChanged,
}: {
  item: Item
  teachers: Named[]
  canEdit: boolean
  year: number
  onChanged: () => void
}) {
  const [pending, start] = useTransition()
  const [add, setAdd] = useState('')
  const linked = (item.raw.linked as { id: string; name: string }[] | undefined) ?? []
  const classes = (item.raw.class_list as { id: string; name: string; weekly: number; teacher: string | null }[] | undefined) ?? []
  const available = teachers.filter((t) => !linked.some((l) => l.id === t.id))

  function act(fn: () => Promise<{ success: boolean; error?: string }>, ok: string) {
    start(async () => {
      const r = await fn()
      if (!r.success) toast.error(r.error ?? 'Não foi possível salvar.')
      else {
        toast.success(ok)
        onChanged()
      }
    })
  }

  return (
    <div className="mb-6 space-y-5 border-b border-areia-escura pb-5">
      <section className="space-y-2">
        <p className="label mb-0">Professores que dão {item.name}</p>
        <p className="text-xs text-cinza">Só estes aparecem ao escolher o professor desta disciplina numa turma.</p>
        {linked.length === 0 ? (
          <p className="rounded-lg bg-dourado/15 px-3 py-2 text-sm text-dourado-escuro">Nenhum professor vinculado ainda.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {linked.map((t) => (
              <li key={t.id} className="inline-flex items-center gap-1 rounded-full border border-areia-escura bg-white py-0.5 pr-1 pl-2.5 text-sm text-marinho">
                {t.name}
                {canEdit && (
                  <button
                    type="button"
                    className="grid size-5 place-items-center rounded-full text-cinza hover:bg-vermelho hover:text-white"
                    disabled={pending}
                    title={`Desvincular ${t.name}`}
                    onClick={() => act(() => unlinkTeacherSubject(t.id, item.id), `${t.name} desvinculado de ${item.name}.`)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <div className="flex gap-2">
            <select className="input min-h-9 flex-1 py-1" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Vincular professor">
              <option value="">Vincular professor…</option>
              {available.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn-primary min-h-9"
              disabled={!add || pending}
              onClick={() => {
                const id = add
                setAdd('')
                act(() => linkTeacherSubject(id, item.id), 'Professor vinculado.')
              }}
            >
              <Plus className="h-4 w-4" /> Vincular
            </button>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <p className="label mb-0">Turmas com {item.name} em {year}</p>
        {classes.length === 0 ? (
          <p className="text-sm text-cinza">Nenhuma turma tem esta disciplina.</p>
        ) : (
          <ul className="divide-y divide-areia-escura rounded-lg border border-areia-escura">
            {classes.map((c) => (
              <li key={c.id}>
                <Link href={`/dashboard/cadastros/turmas/${c.id}#disciplinas`} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm hover:bg-areia">
                  <span className="font-medium text-marinho">{c.name}</span>
                  <span className={cn('text-xs', c.teacher ? 'text-cinza' : 'font-semibold text-dourado-escuro')}>
                    {c.weekly} aulas · {c.teacher ?? 'sem professor'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && <p className="label mb-0">Dados da disciplina</p>}
    </div>
  )
}
