'use client'

import { useCallback, useMemo, useState, useSyncExternalStore, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight, ListChecks, Loader2, Pencil, Plus, Search, Table2 } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Drawer } from '@/components/ui/drawer'
import { ClassForm } from '@/components/classes/class-form'
import {
  addSubjectToClass,
  assignTeacher,
  removeAssignment,
  removeSubjectFromClass,
  setHomeroomTeacher,
  updateClassSubject,
} from '@/app/(dashboard)/dashboard/assignments/actions'
import type { MapaClass, MapaData, MapaSubject, MapaTeacher } from '@/lib/mapa-data'
import { cn } from '@/lib/utils'

const SHIFT: Record<string, string> = { MORNING: 'Matutino', AFTERNOON: 'Vespertino', EVENING: 'Noturno' }
const NO_SEGMENT = '__none__'

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase() || '?'
}

// ─── Nós abertos/fechados, lembrados no navegador ─────────────────────────────

const OPEN_KEY = 'mapa-abertos'
const openListeners = new Set<() => void>()
const subscribeOpen = (l: () => void) => {
  openListeners.add(l)
  return () => {
    openListeners.delete(l)
  }
}
function getOpenSnapshot(): string {
  try {
    return localStorage.getItem(OPEN_KEY) ?? ''
  } catch {
    return ''
  }
}
function setOpenState(next: Record<string, boolean>) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify(next))
  } catch {}
  openListeners.forEach((l) => l())
}

// ─── Pendências ───────────────────────────────────────────────────────────────

/** Quantos dos cinco passos da montagem a turma já tem (dados, grade, disciplinas, professores, regente). */
function classSteps(c: MapaClass, segmentless: boolean): number {
  let n = 0
  if (!segmentless) n++
  if (c.hasGrid) n++
  if (c.subjects.length > 0) n++
  if (c.subjects.length > 0 && c.subjects.every((s) => s.teacherId)) n++
  if (c.homeroomId) n++
  return n
}

function classIssues(c: MapaClass, segmentless: boolean): string[] {
  const out: string[] = []
  const pending = c.subjects.filter((s) => !s.teacherId).length
  if (segmentless) out.push('sem segmento')
  if (c.subjects.length === 0) out.push('sem disciplinas')
  if (pending > 0) out.push(`${plural(pending, 'disciplina', 'disciplinas')} sem professor`)
  if (!c.hasGrid) out.push('sem grade horária')
  return out
}

type DrawerState =
  | { kind: 'assign'; cls: MapaClass; cs: MapaSubject }
  | { kind: 'add-subject'; cls: MapaClass }
  | { kind: 'homeroom'; cls: MapaClass }
  | { kind: 'edit-class'; cls: MapaClass }
  | { kind: 'new-class'; unitId: string; segmentId: string | null }
  | null

export function Mapa({ data, year, years }: { data: MapaData; year: number; years: number[] }) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [onlyPending, setOnlyPending] = useState(false)
  const [drawer, setDrawer] = useState<DrawerState>(null)
  // Celular: um nível por vez (unidade → segmento → turma), com trilha no topo.
  const [path, setPath] = useState<{ unit?: string; segment?: string; cls?: string }>({})
  const openRaw = useSyncExternalStore(subscribeOpen, getOpenSnapshot, () => '')
  const open = useMemo<Record<string, boolean>>(() => {
    try {
      return openRaw ? JSON.parse(openRaw) : {}
    } catch {
      return {}
    }
  }, [openRaw])

  const term = q.trim().toLowerCase()
  const searching = term.length > 0

  /** Padrão: unidades e segmentos abertos, turmas fechadas. */
  const isOpen = useCallback(
    (key: string, kind: 'unit' | 'segment' | 'class') => open[key] ?? kind !== 'class',
    [open],
  )
  function toggle(key: string, kind: 'unit' | 'segment' | 'class') {
    setOpenState({ ...open, [key]: !isOpen(key, kind) })
  }
  function setAll(value: boolean) {
    const next: Record<string, boolean> = {}
    for (const u of data.units) {
      next[`u:${u.id}`] = value
      for (const s of [...u.segments.map((x) => x.id), NO_SEGMENT]) next[`s:${u.id}:${s}`] = value
      for (const c of [...u.segments.flatMap((s) => s.classes), ...u.unassigned]) next[`c:${c.id}`] = value
    }
    setOpenState(next)
  }

  const classMatches = useCallback(
    (c: MapaClass) =>
      !searching ||
      c.name.toLowerCase().includes(term) ||
      (c.homeroomName ?? '').toLowerCase().includes(term) ||
      c.subjects.some((s) => s.name.toLowerCase().includes(term) || (s.teacherName ?? '').toLowerCase().includes(term)),
    [searching, term],
  )
  const hit = (text: string | null | undefined) => searching && !!text && text.toLowerCase().includes(term)

  const close = useCallback(() => setDrawer(null), [])
  function done() {
    close()
    router.refresh()
  }

  const totalIssues = data.units.reduce(
    (n, u) =>
      n +
      u.segments.reduce((m, s) => m + s.classes.filter((c) => classIssues(c, false).length > 0).length, 0) +
      u.unassigned.length,
    0,
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-cinza" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Turma, disciplina ou professor…"
            aria-label="Buscar no mapa"
            className="input min-h-9 w-64 pl-9"
          />
        </label>
        <div className="inline-flex overflow-hidden rounded-lg border border-areia-escura bg-white text-sm" role="group" aria-label="Filtro">
          <button
            className={cn('cursor-pointer px-3 py-1.5', !onlyPending ? 'bg-marinho text-white' : 'text-marinho hover:bg-areia')}
            onClick={() => setOnlyPending(false)}
            aria-pressed={!onlyPending}
          >
            Tudo
          </button>
          <button
            className={cn('cursor-pointer px-3 py-1.5', onlyPending ? 'bg-marinho text-white' : 'text-marinho hover:bg-areia')}
            onClick={() => setOnlyPending(true)}
            aria-pressed={onlyPending}
          >
            Só pendências{totalIssues > 0 && <span className="ml-1.5 rounded-full bg-dourado px-1.5 text-[11px] font-bold text-marinho-escuro">{totalIssues}</span>}
          </button>
        </div>
        <div className="ml-auto flex gap-1 text-xs">
          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setAll(true)}>
            Abrir tudo
          </button>
          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setAll(false)}>
            Recolher tudo
          </button>
        </div>
      </div>

      {data.units.length === 0 && <div className="card py-10 text-center text-sm text-cinza">Nenhuma unidade ativa.</div>}

      {/* Celular: acordeão com trilha */}
      <div className="md:hidden">
        <MobileMapa
          data={data}
          year={year}
          path={path}
          setPath={setPath}
          searching={searching}
          onlyPending={onlyPending}
          classMatches={classMatches}
          hit={hit}
          canEdit={canEdit}
          setDrawer={setDrawer}
        />
      </div>

      {data.units.map((u) => {
        const groups = [
          ...u.segments.map((s) => ({ key: s.id, name: s.name, code: s.code, color: s.color, classes: s.classes, segmentless: false })),
          ...(u.unassigned.length > 0
            ? [{ key: NO_SEGMENT, name: 'Sem segmento', code: '?', color: '#B7791F', classes: u.unassigned, segmentless: true }]
            : []),
        ]
          .map((g) => ({
            ...g,
            classes: g.classes.filter((c) => classMatches(c) && (!onlyPending || classIssues(c, g.segmentless).length > 0)),
          }))
          .filter((g) => g.classes.length > 0 || (!searching && !onlyPending))
        const unitClasses = u.segments.reduce((n, s) => n + s.classes.length, 0) + u.unassigned.length
        const unitPending = u.segments.reduce((n, s) => n + s.classes.filter((c) => classIssues(c, false).length > 0).length, 0) + u.unassigned.length
        const uKey = `u:${u.id}`
        const uOpen = searching || isOpen(uKey, 'unit')
        if ((searching || onlyPending) && groups.length === 0) return null

        return (
          <section key={u.id} className="hidden space-y-2 md:block">
            <div className="card flex flex-wrap items-center gap-3 border-l-4 py-3" style={{ borderLeftColor: '#048BA8' }}>
              <button className="btn-ghost min-h-0 cursor-pointer px-1 py-1" onClick={() => toggle(uKey, 'unit')} aria-expanded={uOpen} aria-label={uOpen ? 'Recolher' : 'Abrir'}>
                {uOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              <h2 className="text-base font-semibold text-marinho">{u.name}</h2>
              <span className="text-xs text-cinza">
                {plural(u.segments.length, 'segmento', 'segmentos')} · {plural(unitClasses, 'turma', 'turmas')} em {year}
              </span>
              {unitPending > 0 ? (
                <span className="chip bg-dourado/20 text-dourado-escuro">{plural(unitPending, 'turma com pendência', 'turmas com pendências')}</span>
              ) : unitClasses > 0 ? (
                <span className="chip bg-verde/10 text-verde">tudo em ordem</span>
              ) : null}
              {canEdit && (
                <button className="btn-ghost ml-auto min-h-8 px-2 text-xs" onClick={() => setDrawer({ kind: 'new-class', unitId: u.id, segmentId: null })}>
                  <Plus className="h-4 w-4" /> turma
                </button>
              )}
            </div>

            {uOpen && (
              <div className="ml-3 space-y-2 border-l-2 border-areia-escura pl-4 sm:ml-5">
                {groups.length === 0 && <p className="py-2 text-sm text-cinza">Nenhuma turma nesta unidade em {year}.</p>}
                {groups.map((g) => {
                  const sKey = `s:${u.id}:${g.key}`
                  const sOpen = searching || onlyPending || isOpen(sKey, 'segment')
                  const pending = g.classes.filter((c) => classIssues(c, g.segmentless).length > 0).length
                  return (
                    <div key={g.key} className="space-y-2">
                      <div className="card flex flex-wrap items-center gap-3 border-l-4 py-2.5" style={{ borderLeftColor: g.color }}>
                        <button className="btn-ghost min-h-0 cursor-pointer px-1 py-1" onClick={() => toggle(sKey, 'segment')} aria-expanded={sOpen} aria-label={sOpen ? 'Recolher' : 'Abrir'}>
                          {sOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                        <h3 className="text-sm font-semibold text-marinho">{g.name}</h3>
                        <span className="text-xs text-cinza">{plural(g.classes.length, 'turma', 'turmas')}</span>
                        {g.segmentless ? (
                          <span className="chip bg-dourado/20 text-dourado-escuro">classificar em Editar</span>
                        ) : pending > 0 ? (
                          <span className="chip bg-dourado/20 text-dourado-escuro">{plural(pending, 'pendência', 'pendências')}</span>
                        ) : (
                          <span className="chip bg-verde/10 text-verde">tudo atribuído</span>
                        )}
                        {!g.segmentless && (
                          <span className="ml-auto flex items-center gap-1">
                            <Link href={`/dashboard/cadastros/segmentos/${g.key}`} className="btn-ghost min-h-8 px-2 text-xs" title="Matriz curricular do segmento">
                              <Table2 className="h-4 w-4" /> matriz
                            </Link>
                            {canEdit && (
                              <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setDrawer({ kind: 'new-class', unitId: u.id, segmentId: g.key })}>
                                <Plus className="h-4 w-4" /> turma
                              </button>
                            )}
                          </span>
                        )}
                      </div>

                      {sOpen && (
                        <div className="ml-3 space-y-2 border-l-2 border-areia-escura pl-4 sm:ml-5">
                          {g.classes.map((c) => {
                            const cKey = `c:${c.id}`
                            const cOpen = searching || isOpen(cKey, 'class')
                            const issues = classIssues(c, g.segmentless)
                            const weekly = c.subjects.reduce((n, s) => n + s.weekly, 0)
                            return (
                              <div key={c.id} className="space-y-2">
                                <div className={cn('card flex flex-wrap items-center gap-2.5 border-l-4 py-2.5', !c.active && 'opacity-60')} style={{ borderLeftColor: '#212F5C' }}>
                                  <button className="btn-ghost min-h-0 cursor-pointer px-1 py-1" onClick={() => toggle(cKey, 'class')} aria-expanded={cOpen} aria-label={cOpen ? 'Recolher' : 'Abrir'}>
                                    {cOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                  </button>
                                  <Link href={`/dashboard/cadastros/turmas/${c.id}`} className={cn('text-sm font-semibold text-marinho hover:underline', hit(c.name) && 'bg-dourado-claro')}>
                                    {c.name}
                                  </Link>
                                  <span className="text-xs text-cinza">
                                    {c.shift ? SHIFT[c.shift] ?? c.shift : 'sem turno'}
                                    {c.homeroomName && (
                                      <>
                                        {' · regente '}
                                        <span className={cn(hit(c.homeroomName) && 'bg-dourado-claro')}>{c.homeroomName}</span>
                                      </>
                                    )}
                                    {!c.active && ' · inativa'}
                                  </span>
                                  <span className="chip">{weekly} aulas/sem</span>
                                  {c.hasGrid && <span className="chip bg-teal/10 text-teal">com grade</span>}
                                  <span className={cn('chip', classSteps(c, g.segmentless) === 5 ? 'bg-verde/10 text-verde' : 'bg-areia-escura text-marinho')}>
                                    {classSteps(c, g.segmentless)}/5 passos
                                  </span>
                                  {issues.map((i) => (
                                    <span key={i} className="chip bg-dourado/20 text-dourado-escuro">
                                      {i}
                                    </span>
                                  ))}
                                  <span className="ml-auto flex items-center gap-1">
                                    <Link href={`/dashboard/cadastros/turmas/${c.id}`} className="btn-ghost min-h-8 px-2 text-xs" title="Montagem da turma: grade, disciplinas, professores e regente, passo a passo">
                                      <ListChecks className="h-4 w-4" /> montar
                                    </Link>
                                    {canEdit && (
                                      <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setDrawer({ kind: 'edit-class', cls: c })}>
                                        <Pencil className="h-4 w-4" /> editar
                                      </button>
                                    )}
                                  </span>
                                </div>

                                {cOpen && (
                                  <ClassBlocks c={c} canEdit={canEdit} hit={hit} setDrawer={setDrawer} />
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )
      })}

      {canEdit && drawer?.kind === 'assign' && (
        <AssignDrawer cls={drawer.cls} cs={drawer.cs} teachers={data.teachers} onClose={close} onDone={done} />
      )}
      {canEdit && drawer?.kind === 'add-subject' && (
        <AddSubjectDrawer cls={drawer.cls} data={data} onClose={close} onDone={done} />
      )}
      {canEdit && drawer?.kind === 'homeroom' && (
        <HomeroomDrawer cls={drawer.cls} teachers={data.teachers} onClose={close} onDone={done} />
      )}
      {canEdit && (drawer?.kind === 'new-class' || drawer?.kind === 'edit-class') && (
        <Drawer
          open
          title={drawer.kind === 'new-class' ? 'Nova turma' : 'Editar turma'}
          subtitle={drawer.kind === 'edit-class' ? drawer.cls.name : `Ano letivo de ${year}`}
          onClose={close}
        >
          <ClassForm
            embedded
            onDone={(id) => {
              if (drawer.kind === 'new-class' && id) {
                router.push(`/dashboard/cadastros/turmas/${id}?passo=2`)
                return
              }
              done()
            }}
            onCancel={close}
            units={data.units}
            segments={data.segments}
            teachers={data.teachers}
            years={years}
            defaultYear={year}
            defaultUnitId={drawer.kind === 'new-class' ? drawer.unitId : undefined}
            defaultSegmentId={drawer.kind === 'new-class' ? (drawer.segmentId ?? undefined) : undefined}
            initialData={
              drawer.kind === 'edit-class'
                ? {
                    id: drawer.cls.id,
                    name: drawer.cls.name,
                    shift: drawer.cls.shift ?? '',
                    year,
                    active: drawer.cls.active,
                    school_unit_id: drawer.cls.unitId,
                    segment_id: drawer.cls.segmentId,
                    homeroom_teacher_id: drawer.cls.homeroomId,
                  }
                : undefined
            }
          />
        </Drawer>
      )}
    </div>
  )
}


/** Blocos Disciplinas e Professores de uma turma (árvore no computador e acordeão no celular). */
function ClassBlocks({
  c,
  canEdit,
  hit,
  setDrawer,
  flat,
}: {
  c: MapaClass
  canEdit: boolean
  hit: (text: string | null | undefined) => boolean
  setDrawer: (d: DrawerState) => void
  /** Sem a linha-guia da árvore (celular). */
  flat?: boolean
}) {
  const teachers = teachersOf(c)
  return (
    <div className={cn("grid gap-2", !flat && "ml-3 border-l-2 border-areia-escura pl-4 sm:ml-5 lg:grid-cols-[3fr_2fr]")}>
      <div className="rounded-xl border border-dashed border-areia-escura bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide text-cinza uppercase">
          <span>Disciplinas · {c.subjects.length}</span>
          {canEdit && (
            <button className="btn-ghost min-h-0 px-1.5 py-0.5 text-[11px] font-semibold tracking-normal normal-case" onClick={() => setDrawer({ kind: 'add-subject', cls: c })}>
              <Plus className="h-3.5 w-3.5" /> disciplina
            </button>
          )}
        </div>
        {c.subjects.length === 0 ? (
          <p className="text-xs text-cinza">Nenhuma disciplina ainda.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {c.subjects.map((s) => (
              <button
                key={s.classSubjectId}
                disabled={!canEdit}
                onClick={() => setDrawer({ kind: 'assign', cls: c, cs: s })}
                title={canEdit ? 'Atribuir professor' : undefined}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-xs transition disabled:cursor-default',
                  s.teacherId ? 'border-areia-escura bg-areia hover:border-marinho' : 'border-dourado/50 bg-dourado/15 hover:border-dourado-escuro',
                  (hit(s.name) || hit(s.teacherName)) && 'ring-2 ring-dourado',
                )}
              >
                <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden />
                <span className="font-medium text-marinho">{s.name}</span>
                <span className={cn('text-cinza', !s.teacherId && 'font-semibold text-dourado-escuro')}>
                  {s.weekly} · {s.teacherName ?? 'sem professor'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="rounded-xl border border-dashed border-areia-escura bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide text-cinza uppercase">
          <span>Professores · {teachers.length}</span>
          {canEdit && (
            <button className="btn-ghost min-h-0 px-1.5 py-0.5 text-[11px] font-semibold tracking-normal normal-case" onClick={() => setDrawer({ kind: 'homeroom', cls: c })}>
              regente
            </button>
          )}
        </div>
        {teachers.length === 0 ? (
          <p className="text-xs text-cinza">Ninguém atribuído ainda.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {teachers.map((t) => (
              <Link
                key={t.id}
                href={`/dashboard/teachers/${t.id}`}
                className={cn('inline-flex items-center gap-1.5 rounded-full border border-areia-escura bg-white py-0.5 pr-2.5 pl-0.5 text-xs text-marinho hover:border-marinho', hit(t.name) && 'ring-2 ring-dourado')}
              >
                <span className="grid h-5 w-5 place-items-center rounded-full bg-marinho text-[9px] font-bold text-white">{initials(t.name)}</span>
                {t.name}
                <span className="text-cinza">
                  {t.lessons > 0 && `${t.lessons} aulas`}
                  {t.homeroom && (t.lessons > 0 ? ' · regente' : 'regente')}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Celular: um nível por vez ────────────────────────────────────────────────

type Path = { unit?: string; segment?: string; cls?: string }

function MobileMapa({
  data,
  year,
  path,
  setPath,
  searching,
  onlyPending,
  classMatches,
  hit,
  canEdit,
  setDrawer,
}: {
  data: MapaData
  year: number
  path: Path
  setPath: (p: Path) => void
  searching: boolean
  onlyPending: boolean
  classMatches: (c: MapaClass) => boolean
  hit: (text: string | null | undefined) => boolean
  canEdit: boolean
  setDrawer: (d: DrawerState) => void
}) {
  const unit = data.units.find((u) => u.id === path.unit)
  const groups = unit
    ? [
        ...unit.segments.map((s) => ({ key: s.id, name: s.name, color: s.color, classes: s.classes, segmentless: false })),
        ...(unit.unassigned.length > 0 ? [{ key: NO_SEGMENT, name: 'Sem segmento', color: '#B7791F', classes: unit.unassigned, segmentless: true }] : []),
      ]
    : []
  const group = groups.find((g) => g.key === path.segment)
  const allClasses = data.units.flatMap((u) => [
    ...u.segments.flatMap((s) => s.classes.map((c) => ({ c, segmentless: false, where: `${u.name} · ${s.name}` }))),
    ...u.unassigned.map((c) => ({ c, segmentless: true, where: `${u.name} · sem segmento` })),
  ])
  const cls = allClasses.find((x) => x.c.id === path.cls)

  const Row = ({ color, title, sub, chip, onClick }: { color: string; title: string; sub: string; chip?: { text: string; ok?: boolean }; onClick: () => void }) => (
    <button type="button" onClick={onClick} className="card flex w-full items-center gap-3 border-l-4 py-3 text-left" style={{ borderLeftColor: color }}>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm font-semibold text-marinho', hit(title) && 'bg-dourado-claro')}>{title}</span>
        <span className="block text-xs text-cinza">{sub}</span>
        {chip && <span className={cn('chip mt-1', chip.ok ? 'bg-verde/10 text-verde' : 'bg-dourado/20 text-dourado-escuro')}>{chip.text}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-cinza" />
    </button>
  )

  const crumbs: { label: string; to: Path }[] = [{ label: 'Unidades', to: {} }]
  if (unit) crumbs.push({ label: unit.name, to: { unit: unit.id } })
  if (unit && group) crumbs.push({ label: group.name, to: { unit: unit.id, segment: group.key } })
  if (cls) crumbs.push({ label: cls.c.name, to: path })

  // Busca ou "só pendências": lista direta das turmas que batem, sem descer nível a nível.
  const filtered = searching || onlyPending
  const list = filtered ? allClasses.filter((x) => classMatches(x.c) && (!onlyPending || classIssues(x.c, x.segmentless).length > 0)) : []

  return (
    <div className="space-y-2">
      {!filtered && (
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1 text-xs text-cinza">
          {crumbs.map((cr, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3" />}
              {i === crumbs.length - 1 ? (
                <b className="text-marinho">{cr.label}</b>
              ) : (
                <button type="button" className="underline" onClick={() => setPath(cr.to)}>{cr.label}</button>
              )}
            </span>
          ))}
        </nav>
      )}

      {filtered && (
        <>
          {list.length === 0 && <p className="py-4 text-center text-sm text-cinza">Nenhuma turma encontrada.</p>}
          {list.map(({ c, segmentless, where }) => {
            const issues = classIssues(c, segmentless)
            return (
              <div key={c.id} className="space-y-2">
                <Row color="#212F5C" title={c.name} sub={where} chip={issues.length ? { text: issues.join(' · ') } : { text: 'tudo em ordem', ok: true }} onClick={() => setPath({ unit: data.units.find((u) => u.segments.some((s) => s.classes.includes(c)) || u.unassigned.includes(c))?.id, segment: segmentless ? NO_SEGMENT : data.units.flatMap((u) => u.segments).find((s) => s.classes.includes(c))?.id, cls: c.id })} />
              </div>
            )
          })}
        </>
      )}

      {!filtered && !unit &&
        data.units.map((u) => {
          const n = u.segments.reduce((x, s) => x + s.classes.length, 0) + u.unassigned.length
          const pend = u.segments.reduce((x, s) => x + s.classes.filter((c) => classIssues(c, false).length > 0).length, 0) + u.unassigned.length
          return <Row key={u.id} color="#048BA8" title={u.name} sub={`${plural(u.segments.length, 'segmento', 'segmentos')} · ${plural(n, 'turma', 'turmas')} em ${year}`} chip={n === 0 ? undefined : pend > 0 ? { text: plural(pend, 'turma com pendência', 'turmas com pendências') } : { text: 'tudo em ordem', ok: true }} onClick={() => setPath({ unit: u.id })} />
        })}

      {!filtered && unit && !group && (
        <>
          {groups.length === 0 && <p className="py-4 text-center text-sm text-cinza">Nenhuma turma nesta unidade em {year}.</p>}
          {groups.map((g) => {
            const pend = g.classes.filter((c) => classIssues(c, g.segmentless).length > 0).length
            return <Row key={g.key} color={g.color} title={g.name} sub={plural(g.classes.length, 'turma', 'turmas')} chip={g.segmentless ? { text: 'classificar em Editar' } : pend > 0 ? { text: plural(pend, 'pendência', 'pendências') } : { text: 'tudo atribuído', ok: true }} onClick={() => setPath({ unit: unit.id, segment: g.key })} />
          })}
          {canEdit && (
            <button className="btn-outline w-full" onClick={() => setDrawer({ kind: 'new-class', unitId: unit.id, segmentId: null })}>
              <Plus className="h-4 w-4" /> Nova turma em {unit.name}
            </button>
          )}
        </>
      )}

      {!filtered && unit && group && !cls && (
        <>
          {group.classes.map((c) => {
            const issues = classIssues(c, group.segmentless)
            return <Row key={c.id} color="#212F5C" title={c.name} sub={`${c.shift ? SHIFT[c.shift] ?? c.shift : 'sem turno'}${c.homeroomName ? ` · regente ${c.homeroomName}` : ''}`} chip={issues.length ? { text: issues.join(' · ') } : { text: 'tudo em ordem', ok: true }} onClick={() => setPath({ ...path, cls: c.id })} />
          })}
          {canEdit && !group.segmentless && (
            <button className="btn-outline w-full" onClick={() => setDrawer({ kind: 'new-class', unitId: unit.id, segmentId: group.key })}>
              <Plus className="h-4 w-4" /> Nova turma em {group.name}
            </button>
          )}
        </>
      )}

      {cls && (
        <div className="space-y-2">
          <div className="card flex flex-wrap items-center gap-2 border-l-4 py-2.5" style={{ borderLeftColor: '#212F5C' }}>
            <h4 className="text-sm font-semibold text-marinho">{cls.c.name}</h4>
            <span className="text-xs text-cinza">{cls.where}</span>
            {classIssues(cls.c, cls.segmentless).map((i) => (
              <span key={i} className="chip bg-dourado/20 text-dourado-escuro">{i}</span>
            ))}
            <span className="ml-auto flex items-center gap-1">
              <Link href={`/dashboard/cadastros/turmas/${cls.c.id}`} className="btn-ghost min-h-8 px-2 text-xs">
                <ListChecks className="h-4 w-4" /> montar
              </Link>
              {canEdit && (
                <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => setDrawer({ kind: 'edit-class', cls: cls.c })}>
                  <Pencil className="h-4 w-4" /> editar
                </button>
              )}
            </span>
          </div>
          <ClassBlocks c={cls.c} canEdit={canEdit} hit={hit} setDrawer={setDrawer} flat />
        </div>
      )}
    </div>
  )
}

/** Professores da turma: soma das atribuições mais a regente. */
function teachersOf(c: MapaClass) {
  const map = new Map<string, { id: string; name: string; lessons: number; homeroom: boolean }>()
  for (const s of c.subjects) {
    if (!s.teacherId || !s.teacherName) continue
    const t = map.get(s.teacherId) ?? { id: s.teacherId, name: s.teacherName, lessons: 0, homeroom: false }
    t.lessons += s.weekly
    map.set(s.teacherId, t)
  }
  if (c.homeroomId && c.homeroomName) {
    const t = map.get(c.homeroomId) ?? { id: c.homeroomId, name: c.homeroomName, lessons: 0, homeroom: true }
    t.homeroom = true
    map.set(c.homeroomId, t)
  }
  return [...map.values()].sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name, 'pt-BR'))
}

// ─── Painel: atribuir professor ───────────────────────────────────────────────

function AssignDrawer({
  cls,
  cs,
  teachers,
  onClose,
  onDone,
}: {
  cls: MapaClass
  cs: MapaSubject
  teachers: MapaTeacher[]
  onClose: () => void
  onDone: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [filter, setFilter] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [weekly, setWeekly] = useState(cs.weekly)
  const [allowDouble, setAllowDouble] = useState(cs.allowDouble)
  const changedLoad = weekly !== cs.weekly || allowDouble !== cs.allowDouble

  // Só quem leciona a disciplina (vínculo); "ver todos" abre a lista inteira e, ao escolher, cria o vínculo.
  const linked = teachers.filter((t) => t.subjectIds.includes(cs.subjectId) || t.id === cs.teacherId)
  const term = filter.trim().toLowerCase()
  const list = (showAll ? teachers : linked).filter((t) => t.name.toLowerCase().includes(term))

  function act(fn: () => Promise<{ success: boolean; error?: string }>, ok: string) {
    startTransition(async () => {
      const r = await fn()
      if (!r.success) toast.error(r.error ?? 'Não foi possível salvar.')
      else {
        toast.success(ok)
        onDone()
      }
    })
  }

  return (
    <Drawer open title={cs.name} subtitle={`${cls.name} · ${cs.weekly} aulas por semana`} onClose={onClose}>
      <div className="space-y-5">
        <section className="space-y-2">
          <p className="label mb-0">Professor</p>
          {cs.teacherId ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-areia px-3 py-2 text-sm">
              <span className="font-semibold text-marinho">{cs.teacherName}</span>
              <button className="btn-ghost min-h-8 px-2 text-xs text-vermelho" disabled={pending} onClick={() => act(() => removeAssignment(cs.classSubjectId), 'Professor removido.')}>
                remover
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-dourado/15 px-3 py-2 text-sm font-semibold text-dourado-escuro">Sem professor. Escolha abaixo.</p>
          )}
          <input
            type="search"
            className="input min-h-9"
            placeholder="Filtrar professores…"
            aria-label="Filtrar professores"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <ul className="max-h-72 divide-y divide-areia-escura overflow-y-auto rounded-lg border border-areia-escura">
            {list.map((t) => {
              const current = t.id === cs.teacherId
              const after = t.load + (current ? 0 : cs.weekly)
              const over = t.maxWeekly != null && after > t.maxWeekly
              return (
                <li key={t.id}>
                  <button
                    disabled={pending || current}
                    onClick={() => act(() => assignTeacher(cs.classSubjectId, t.id), `${t.name} atribuído a ${cs.name} em ${cls.name}.`)}
                    className={cn('flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-areia disabled:cursor-default', current && 'bg-marinho/5')}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-marinho text-[10px] font-bold text-white">{initials(t.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-marinho">
                        {t.name}
                        {current && <span className="ml-1.5 text-xs text-cinza">(atual)</span>}
                        {showAll && !t.subjectIds.includes(cs.subjectId) && <span className="ml-1.5 text-xs text-dourado-escuro">(não vinculado)</span>}
                      </span>
                      <span className={cn('block text-xs', over ? 'font-semibold text-vermelho' : 'text-cinza')}>
                        {t.load} aulas/sem hoje{!current && ` → ${after} com esta`}
                        {t.maxWeekly != null && ` · limite ${t.maxWeekly}`}
                        {t.homerooms > 0 && ` · regente de ${t.homerooms}`}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
            {list.length === 0 && (
              <li className="px-3 py-3 text-sm text-cinza">{showAll || term ? 'Nenhum professor com esse nome.' : `Ninguém vinculado a ${cs.name} ainda.`}</li>
            )}
          </ul>
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs text-cinza underline hover:text-marinho">
            {showAll ? `Só vinculados a ${cs.name} (${linked.length})` : `Ver todos os professores (${teachers.length})`}
          </button>
        </section>

        <section className="space-y-2 border-t border-areia-escura pt-4">
          <p className="label mb-0">Carga na turma</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block text-xs text-cinza">
              Aulas por semana
              <input type="number" min={1} max={40} className="input mt-1 min-h-9 w-24" value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} />
            </label>
            <label className="flex items-center gap-2 pb-2.5 text-sm text-marinho">
              <input type="checkbox" className="h-4 w-4 accent-marinho" checked={allowDouble} onChange={(e) => setAllowDouble(e.target.checked)} />
              permite aula dupla
            </label>
            <button
              className="btn-outline min-h-9 px-3 text-sm"
              disabled={pending || !changedLoad}
              onClick={() => act(() => updateClassSubject(cs.classSubjectId, weekly, allowDouble), 'Carga atualizada.')}
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar carga
            </button>
          </div>
        </section>

        <section className="border-t border-areia-escura pt-4">
          <button
            className="btn-ghost min-h-9 px-3 text-sm text-vermelho hover:bg-vermelho/10"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Tirar ${cs.name} da turma ${cls.name}?`)) {
                act(() => removeSubjectFromClass(cs.classSubjectId), `${cs.name} removida de ${cls.name}.`)
              }
            }}
          >
            Tirar a disciplina desta turma
          </button>
        </section>
      </div>
    </Drawer>
  )
}

// ─── Painel: acrescentar disciplina ───────────────────────────────────────────

function AddSubjectDrawer({ cls, data, onClose, onDone }: { cls: MapaClass; data: MapaData; onClose: () => void; onDone: () => void }) {
  const [pending, startTransition] = useTransition()
  const have = new Set(cls.subjects.map((s) => s.subjectId))
  const available = data.subjects.filter((s) => !have.has(s.id))

  // Sugestão: a carga que a mesma disciplina tem numa turma irmã do mesmo segmento.
  const siblings = useMemo(() => {
    const all = data.units.flatMap((u) => [...u.segments.flatMap((s) => s.classes), ...u.unassigned])
    return all.filter((c) => c.id !== cls.id && c.segmentId != null && c.segmentId === cls.segmentId)
  }, [data, cls])
  function suggestion(subjectId: string) {
    for (const c of siblings) {
      const s = c.subjects.find((x) => x.subjectId === subjectId)
      if (s) return { weekly: s.weekly, allowDouble: s.allowDouble, from: c.name }
    }
    return null
  }

  const [subjectId, setSubjectId] = useState(available[0]?.id ?? '')
  const sug = subjectId ? suggestion(subjectId) : null
  const [weekly, setWeekly] = useState<number>(sug?.weekly ?? 2)
  const [allowDouble, setAllowDouble] = useState(sug?.allowDouble ?? false)
  const [touched, setTouched] = useState(false)

  function pick(id: string) {
    setSubjectId(id)
    const s = suggestion(id)
    if (!touched) {
      setWeekly(s?.weekly ?? 2)
      setAllowDouble(s?.allowDouble ?? false)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!subjectId) return
    startTransition(async () => {
      const r = await addSubjectToClass(cls.id, subjectId, weekly, allowDouble)
      if (!r.success) toast.error(r.error ?? 'Não foi possível acrescentar.')
      else {
        toast.success('Disciplina acrescentada. Agora é só atribuir o professor.')
        onDone()
      }
    })
  }

  return (
    <Drawer open title="Acrescentar disciplina" subtitle={cls.name} onClose={onClose}>
      {available.length === 0 ? (
        <p className="text-sm text-cinza">A turma já tem todas as disciplinas cadastradas.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="label">Disciplina</span>
            <select className="input" value={subjectId} onChange={(e) => pick(e.target.value)}>
              {available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block text-xs text-cinza">
              Aulas por semana
              <input
                type="number"
                min={1}
                max={40}
                className="input mt-1 min-h-9 w-24"
                value={weekly}
                onChange={(e) => {
                  setTouched(true)
                  setWeekly(Number(e.target.value))
                }}
              />
            </label>
            <label className="flex items-center gap-2 pb-2.5 text-sm text-marinho">
              <input
                type="checkbox"
                className="h-4 w-4 accent-marinho"
                checked={allowDouble}
                onChange={(e) => {
                  setTouched(true)
                  setAllowDouble(e.target.checked)
                }}
              />
              permite aula dupla
            </label>
          </div>
          {sug && <p className="text-xs text-cinza">Sugestão copiada de {sug.from}: {sug.weekly} aulas por semana.</p>}
          <div className="flex justify-end gap-2 border-t border-areia-escura pt-4">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={pending || !subjectId || weekly < 1}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />} Acrescentar
            </button>
          </div>
        </form>
      )}
    </Drawer>
  )
}

// ─── Painel: regente ──────────────────────────────────────────────────────────

function HomeroomDrawer({ cls, teachers, onClose, onDone }: { cls: MapaClass; teachers: MapaTeacher[]; onClose: () => void; onDone: () => void }) {
  const [pending, startTransition] = useTransition()
  const [teacherId, setTeacherId] = useState(cls.homeroomId ?? '')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await setHomeroomTeacher(cls.id, teacherId || null)
      if (!r.success) toast.error(r.error ?? 'Não foi possível salvar.')
      else {
        toast.success(teacherId ? 'Regente definida.' : 'Turma sem regente.')
        onDone()
      }
    })
  }
  return (
    <Drawer open title="Professora regente" subtitle={cls.name} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-cinza">
          Conduz as rotinas da grade da turma (leitura em voz alta, higienização no Infantil). Nesses horários ela fica ocupada e o gerador não lhe dá aula em outra turma.
        </p>
        <select className="input" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} aria-label="Regente">
          <option value="">Nenhuma</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.homerooms > 0 ? ` · já regente de ${t.homerooms}` : ''}
            </option>
          ))}
        </select>
        <div className="flex justify-end gap-2 border-t border-areia-escura pt-4">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
          </button>
        </div>
      </form>
    </Drawer>
  )
}
