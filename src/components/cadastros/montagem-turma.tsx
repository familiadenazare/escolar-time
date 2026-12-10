'use client'

import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Circle, Copy, Pencil, PencilRuler, Plus, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Drawer } from '@/components/ui/drawer'
import { Modal } from '@/components/ui/modal'
import { ClassForm } from '@/components/classes/class-form'
import {
  addSubjectToClass,
  assignTeacher,
  removeAssignment,
  removeSubjectFromClass,
  setHomeroomTeacher,
  updateClassSubject,
} from '@/app/(dashboard)/dashboard/assignments/actions'
import { applySegmentMatrix, copyClassFrom, copyGridFromClass, copySubjectsFromClass, setGroupKey } from '@/app/(dashboard)/dashboard/cadastros/turmas/actions'
import type { MontagemData, MontagemSubject } from '@/lib/montagem-data'
import { cn } from '@/lib/utils'

const SHIFT: Record<string, string> = { MORNING: 'Matutino', AFTERNOON: 'Vespertino', EVENING: 'Noturno' }
const DAY: Record<number, string> = { 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' }

type StepState = 'done' | 'partial' | 'todo' | 'optional'
type Named = { id: string; name: string }

type Result = { success: boolean; error?: string }

export function MontagemTurma({
  data,
  units,
  segments,
  years,
  initialStep,
}: {
  data: MontagemData
  units: Named[]
  segments: Named[]
  years: number[]
  initialStep?: number
}) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const { cls, grids, subjects, teachers } = data
  const activeGrid = grids.find((g) => g.active) ?? null
  const capacity = activeGrid?.lessons ?? null
  const total = subjects.reduce((n, s) => n + s.weekly, 0)
  const noTeacher = subjects.filter((s) => !s.teacherId).length

  const steps = useMemo((): { n: number; label: string; state: StepState; hint: string }[] => {
    const matrix: StepState =
      subjects.length === 0 ? 'todo' : capacity !== null && total !== capacity ? 'partial' : 'done'
    const profs: StepState = subjects.length === 0 ? 'todo' : noTeacher > 0 ? 'partial' : 'done'
    const ready = activeGrid && subjects.length > 0 && noTeacher === 0 && (capacity === null || total === capacity)
    return [
      { n: 1, label: 'Dados', state: cls.segmentId ? 'done' : 'partial', hint: cls.segmentId ? `${cls.unitName} · ${cls.shift ? SHIFT[cls.shift] : 'sem turno'}` : 'sem segmento' },
      { n: 2, label: 'Grade horária', state: activeGrid ? 'done' : 'todo', hint: activeGrid ? `${activeGrid.lessons} aulas/semana` : 'nenhuma grade ativa' },
      { n: 3, label: 'Disciplinas e carga', state: matrix, hint: subjects.length === 0 ? 'nenhuma disciplina' : capacity === null ? `${total} aulas` : `${total} de ${capacity} aulas` },
      { n: 4, label: 'Professores', state: profs, hint: subjects.length === 0 ? '—' : noTeacher === 0 ? 'todos definidos' : `${noTeacher} sem professor` },
      { n: 5, label: 'Regente', state: ready ? (cls.homeroomId ? 'done' : 'optional') : 'todo', hint: cls.homeroomName ?? 'sem regente' },
    ]
  }, [cls, activeGrid, subjects, capacity, total, noTeacher])

  const [editOpen, setEditOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [poolOpen, setPoolOpen] = useState(subjects.length === 0)
  const [pending, start] = useTransition()

  function act(fn: () => Promise<Result>, ok?: string) {
    start(async () => {
      const r = await fn()
      if (!r.success) toast.error(r.error ?? 'Não foi possível salvar.')
      else {
        if (ok) toast.success(ok)
        router.refresh()
      }
    })
  }

  // Tudo da turma numa página só; a barra de passos leva à seção (e ?passo=N também).
  const ANCHOR: Record<number, string> = { 1: 'dados', 2: 'grade', 3: 'disciplinas', 4: 'disciplinas', 5: 'regente' }
  function goTo(n: number) {
    document.getElementById(ANCHOR[n] ?? 'dados')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  useEffect(() => {
    if (initialStep && initialStep > 1) document.getElementById(ANCHOR[initialStep] ?? 'dados')?.scrollIntoView({ block: 'start' })
    // só na abertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const done = steps.filter((s) => s.state === 'done' || s.state === 'optional').length

  return (
    <div className="space-y-5">
      <div id="dados" className="scroll-mt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="page-title flex items-center gap-2 text-xl sm:text-2xl">
            <span className="inline-block h-5 w-1.5 rounded-full" style={{ background: cls.segmentColor ?? '#212F5C' }} />
            {cls.name}
          </h1>
          <span className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="chip">{cls.unitName}</span>
            <span className={cn('chip', !cls.segmentId && 'bg-dourado/20 text-dourado-escuro')}>{cls.segmentName ?? 'sem segmento'}</span>
            <span className={cn('chip', !cls.shift && 'bg-dourado/20 text-dourado-escuro')}>{cls.shift ? SHIFT[cls.shift] : 'sem turno'}</span>
            <span className="chip">{cls.year}</span>
            {!cls.active && <span className="chip">inativa</span>}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            <span className={cn('chip', done === 5 ? 'bg-verde/10 text-verde' : 'bg-dourado/20 text-dourado-escuro')}>{done} de 5 prontos</span>
            {canEdit && (
              <button type="button" className="btn-ghost min-h-8 px-2.5 py-1 text-xs" onClick={() => setEditOpen(true)}>
                <Pencil className="h-3.5 w-3.5" /> Editar dados
              </button>
            )}
            {canEdit && data.others.length > 0 && (
              <button type="button" className="btn-outline min-h-8 px-3 py-1 text-xs" onClick={() => setCopyOpen(true)}>
                <Copy className="h-3.5 w-3.5" /> Copiar tudo de outra turma
              </button>
            )}
          </span>
        </div>

        {/* Checklist: o que já está pronto; clicar leva à seção */}
        <ol className="sticky top-0 z-20 -mx-1 flex gap-1 overflow-x-auto bg-areia/95 px-1 py-1.5 backdrop-blur" aria-label="O que falta na turma">
          {steps.map((s) => (
            <li key={s.n} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => goTo(s.n)}
                title={s.hint}
                className="flex w-full items-center gap-2 rounded-lg border border-areia-escura bg-white px-2.5 py-1.5 text-left text-marinho transition hover:border-marinho/50"
              >
                <StepMark n={s.n} state={s.state} small />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold">{s.label}</span>
                  <span className="hidden truncate text-[10px] text-cinza lg:block">{s.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {/* Grade horária */}
      <Section id="grade" title="Grade horária" subtitle="Os dias e horários de aula da turma. É ela que diz quantas aulas cabem por semana.">
        {grids.length === 0 ? (
          <p className="rounded-lg bg-dourado/15 px-3 py-2 text-sm text-dourado-escuro">Esta turma ainda não tem grade horária.</p>
        ) : (
          <ul className="space-y-2">
            {grids.map((g) => (
              <li key={g.id} className={cn('flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm', g.active ? 'border-verde/40 bg-verde/5' : 'border-areia-escura bg-white opacity-70')}>
                <span className="font-medium text-marinho">{g.name}</span>
                <span className="text-xs text-cinza">{g.vigencia ? `vigência ${g.vigencia}` : 'sem vigência'} · {g.days.map((d) => DAY[d]).join(', ')}</span>
                <span className="chip">{g.lessons} aulas/semana</span>
                {g.routines.length > 0 && <span className="chip bg-teal/10 text-teal">{g.routines.length} rotina(s)</span>}
                <span className={cn('chip', g.active ? 'bg-verde/10 text-verde' : '')}>{g.active ? 'ativa' : 'inativa'}</span>
                {canEdit && (
                  <Link href={`/dashboard/grids/${g.id}/edit`} className="btn-ghost ml-auto min-h-8 px-2 text-xs">
                    <Pencil className="h-3.5 w-3.5" /> editar horários
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        {activeGrid && <GridPreview grid={activeGrid} />}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/dashboard/grids/new?turma=${cls.id}`} className="btn-outline min-h-9">
              <Plus className="h-4 w-4" /> Nova grade do zero
            </Link>
            {data.siblings.length > 0 && <CopyGridButton siblings={data.siblings} pending={pending} onCopy={(gid) => act(() => copyGridFromClass(gid, cls.id), 'Grade copiada.')} />}
          </div>
        )}
      </Section>

      {/* Disciplinas, carga e professores */}
      <Section
        id="disciplinas"
        title="Disciplinas e professores"
        subtitle="Cada linha é uma disciplina da turma: quantas aulas por semana, se pode ter aula dupla e quem dá. O total precisa bater com a grade."
      >
        {canEdit && (
          <div>
            <button type="button" onClick={() => setPoolOpen((v) => !v)} className={cn('btn min-h-9 px-3', poolOpen ? 'bg-marinho text-white' : 'btn-outline')}>
              <Plus className="h-4 w-4" /> {poolOpen ? 'Fechar a escolha de disciplinas' : 'Adicionar disciplinas'}
            </button>
          </div>
        )}
        {canEdit && poolOpen && <SubjectPool data={data} pending={pending} act={act} />}
        <MatrixTable data={data} canEdit={canEdit} pending={pending} act={act} capacity={capacity} total={total} />
      </Section>

      {/* Regente e prontidão */}
      <Section id="regente" title="Regente e horário" subtitle="A regente conduz as rotinas da grade (leitura, acolhida…) e não pode estar em aula em outra turma nesses horários.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <label className="label" htmlFor="homeroom">Regente</label>
            <select
              id="homeroom"
              className="input"
              value={cls.homeroomId ?? ''}
              disabled={!canEdit || pending}
              onChange={(e) => act(() => setHomeroomTeacher(cls.id, e.target.value || null), e.target.value ? 'Regente definida.' : 'Regente removida.')}
            >
              <option value="">Sem regente</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.maxWeekly ? ` (${t.load}/${t.maxWeekly})` : ` (${t.load} aulas)`}
                </option>
              ))}
            </select>
            {activeGrid && activeGrid.routines.length > 0 ? (
              <div className="rounded-lg border border-teal/30 bg-teal/5 p-3 text-xs text-teal-dark">
                <p className="mb-1 font-semibold">Rotinas da grade que a regente conduz</p>
                <ul className="space-y-0.5">
                  {activeGrid.routines.map((r, i) => (
                    <li key={i}>{DAY[r.day]} {r.order}ª · {r.label || 'Rotina'} ({r.start}–{r.end})</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-cinza">A grade ativa não tem rotinas; a regente é opcional.</p>
            )}
          </div>
          <div className="space-y-2">
            <p className="label">Pronto para o horário?</p>
            <ul className="space-y-1.5 text-sm">
              {steps.slice(0, 4).map((s) => (
                <li key={s.n} className="flex items-center gap-2">
                  <StepMark n={s.n} state={s.state} small />
                  <button type="button" className="text-left hover:underline" onClick={() => goTo(s.n)}>
                    {s.label}: <span className="text-cinza">{s.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
            {steps.slice(0, 4).every((s) => s.state === 'done') ? (
              <div className="rounded-lg bg-verde/10 p-3 text-sm text-verde">
                <Check className="mr-1 inline h-4 w-4" /> Tudo certo. A turma entra no próximo rascunho do Estúdio.
                <Link href={`/dashboard/montar`} className="mt-2 flex items-center gap-1 font-semibold underline">
                  <PencilRuler className="h-4 w-4" /> Montar o horário
                </Link>
              </div>
            ) : (
              <p className="rounded-lg bg-dourado/15 p-3 text-sm text-dourado-escuro">Complete o que está em amarelo acima para a turma entrar no horário sem pendências.</p>
            )}
          </div>
        </div>
      </Section>

      {canEdit && copyOpen && <CopyAllModal data={data} onClose={() => setCopyOpen(false)} />}

      {canEdit && (
        <Drawer open={editOpen} title="Editar turma" subtitle={cls.name} onClose={() => setEditOpen(false)}>
          <ClassForm
            embedded
            onDone={() => {
              setEditOpen(false)
              router.refresh()
            }}
            onCancel={() => setEditOpen(false)}
            units={units}
            segments={segments}
            teachers={teachers}
            years={years}
            defaultYear={cls.year}
            initialData={{
              id: cls.id,
              name: cls.name,
              shift: cls.shift ?? '',
              year: cls.year,
              active: cls.active,
              school_unit_id: cls.unitId,
              segment_id: cls.segmentId,
              homeroom_teacher_id: cls.homeroomId,
            }}
          />
        </Drawer>
      )}
    </div>
  )
}

// ─── Tabela: disciplina, carga, aula dupla, professor e agrupamento numa linha ─

function MatrixTable({
  data,
  canEdit,
  pending,
  act,
  capacity,
  total,
}: {
  data: MontagemData
  canEdit: boolean
  pending: boolean
  act: (fn: () => Promise<Result>, ok?: string) => void
  capacity: number | null
  total: number
}) {
  const { subjects, teachers } = data
  const diff = capacity === null ? null : total - capacity

  return (
    <div className="card overflow-x-auto p-0">
      <table className="tabela tabela-compacta">
        <thead>
          <tr>
            <th>Disciplina</th>
            <th className="w-24">Aulas / sem</th>
            <th className="w-16 text-center">Dupla</th>
            <th>Professor</th>
            <th className="w-32">Agrupada</th>
            {canEdit && <th className="w-12" />}
          </tr>
        </thead>
        <tbody>
          {subjects.length === 0 && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-sm text-cinza">Nenhuma disciplina nesta turma ainda. Use “Adicionar disciplinas”.</td>
            </tr>
          )}
          {subjects.map((s) => (
            <SubjectRow key={s.classSubjectId} s={s} teachers={teachers} canEdit={canEdit} pending={pending} act={act} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="font-semibold text-marinho">Total</td>
            <td colSpan={5}>
              <span className={cn('inline-flex items-center gap-2 rounded-md px-2 py-0.5 text-sm font-semibold', diff === 0 ? 'bg-verde/10 text-verde' : diff === null ? 'text-marinho' : 'bg-dourado/20 text-dourado-escuro')}>
                {total} aulas
                {capacity !== null && ` · grade comporta ${capacity}`}
                {diff !== null && diff !== 0 && (diff > 0 ? ` · sobram ${diff}` : ` · faltam ${-diff}`)}
                {capacity === null && ' · sem grade ativa para comparar'}
              </span>
              {subjects.some((s) => !s.teacherId) && (
                <span className="ml-2 inline-flex rounded-md bg-dourado/20 px-2 py-0.5 text-sm font-semibold text-dourado-escuro">
                  {subjects.filter((s) => !s.teacherId).length} sem professor
                </span>
              )}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

// ─── Painel de disciplinas: de onde escolher (todas, matriz do segmento, outra turma) ──

type PoolSource = { kind: 'all' } | { kind: 'matrix' } | { kind: 'class'; id: string }

function SubjectPool({ data, pending, act }: { data: MontagemData; pending: boolean; act: (fn: () => Promise<Result>, ok?: string) => void }) {
  const { cls, subjects, catalog, matrix, others } = data
  const [source, setSource] = useState<PoolSource>(() => (matrix.length > 0 ? { kind: 'matrix' } : others[0] ? { kind: 'class', id: others[0].id } : { kind: 'all' }))
  const [q, setQ] = useState('')
  const inClass = new Set(subjects.map((s) => s.subjectId))
  const byId = new Map(catalog.map((c) => [c.id, c]))
  const other = source.kind === 'class' ? others.find((o) => o.id === source.id) : null

  // Itens do painel: nome + carga sugerida (da matriz ou da turma de origem).
  type PoolItem = { id: string; name: string; color: string | null; weekly: number | null; allowDouble: boolean }
  let items: PoolItem[]
  if (source.kind === 'matrix') {
    items = matrix.map((m) => ({ id: m.subjectId, name: m.name, color: byId.get(m.subjectId)?.color ?? null, weekly: m.weekly, allowDouble: m.allowDouble }))
  } else if (other) {
    items = other.subjects.map((x) => ({ id: x.subjectId, name: byId.get(x.subjectId)?.name ?? '?', color: byId.get(x.subjectId)?.color ?? null, weekly: x.weekly, allowDouble: x.allowDouble }))
  } else {
    const m = new Map(matrix.map((x) => [x.subjectId, x]))
    items = catalog.map((c) => ({ id: c.id, name: c.name, color: c.color, weekly: m.get(c.id)?.weekly ?? null, allowDouble: m.get(c.id)?.allowDouble ?? false }))
  }
  const term = q.trim().toLowerCase()
  items = items.filter((i) => !term || i.name.toLowerCase().includes(term)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const missing = items.filter((i) => !inClass.has(i.id))

  function addAll() {
    if (source.kind === 'matrix') {
      act(async () => {
        const r = await applySegmentMatrix(cls.id)
        if (r.success) toast.success(`${r.added ?? 0} disciplina(s) adicionada(s).`)
        return r
      })
    } else if (other) {
      act(async () => {
        const r = await copySubjectsFromClass(cls.id, other.id)
        if (r.success) toast.success(`${r.added ?? 0} disciplina(s) copiada(s) de ${other.name}.`)
        return r
      })
    }
  }

  const tab = (active: boolean) =>
    cn('rounded-lg px-3 py-1.5 text-sm font-medium transition', active ? 'bg-marinho text-white' : 'bg-white text-marinho hover:bg-areia border border-areia-escura')

  return (
    <div className="space-y-3 rounded-xl border border-marinho/20 bg-areia/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-marinho">Escolha as disciplinas:</span>
        <button type="button" className={tab(source.kind === 'all')} onClick={() => setSource({ kind: 'all' })}>
          Todas ({catalog.length})
        </button>
        {cls.segmentId && (
          <button type="button" className={tab(source.kind === 'matrix')} onClick={() => setSource({ kind: 'matrix' })} title={matrix.length === 0 ? 'O segmento ainda não tem matriz' : undefined}>
            Matriz do {cls.segmentName} ({matrix.length})
          </button>
        )}
        {others.length > 0 && (
          <span className="flex items-center gap-1">
            <button type="button" className={tab(source.kind === 'class')} onClick={() => setSource({ kind: 'class', id: other?.id ?? others[0]!.id })}>
              De outra turma
            </button>
            {source.kind === 'class' && (
              <select className="input min-h-9 w-auto py-1 text-sm" value={source.id} onChange={(e) => setSource({ kind: 'class', id: e.target.value })} aria-label="Turma de origem">
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} · {o.segmentName ?? 'sem segmento'} · {o.subjects.length} disc.
                  </option>
                ))}
              </select>
            )}
          </span>
        )}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar disciplinas" className="input ml-auto min-h-9 w-40 py-1 text-sm" />
      </div>

      {source.kind === 'matrix' && matrix.length === 0 && (
        <p className="text-sm text-cinza">
          O segmento {cls.segmentName} ainda não tem matriz curricular.{' '}
          <Link href={`/dashboard/cadastros/segmentos/${cls.segmentId}`} className="font-semibold text-marinho underline">Montar a matriz</Link> para preencher todas as turmas de uma vez.
        </p>
      )}
      {items.length === 0 && !(source.kind === 'matrix' && matrix.length === 0) && <p className="text-sm text-cinza">Nenhuma disciplina encontrada.</p>}

      <ul className="grid gap-1.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {items.map((i) => {
          const added = inClass.has(i.id)
          return (
            <li key={i.id}>
              <button
                type="button"
                disabled={added || pending}
                onClick={() => act(() => addSubjectToClass(cls.id, i.id, i.weekly ?? 2, i.allowDouble), `${i.name} adicionada.`)}
                title={added ? 'Já está na turma' : `Adicionar com ${i.weekly ?? 2} aula(s) por semana`}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg border-l-[3px] px-2.5 py-1.5 text-left text-sm transition',
                  added ? 'border border-l-[3px] border-areia-escura bg-white/60 text-cinza' : 'bg-white text-marinho shadow-sm hover:-translate-y-px hover:shadow'
                )}
                style={{ borderLeftColor: i.color ?? '#5D6678' }}
              >
                {added ? <Check className="h-3.5 w-3.5 shrink-0 text-verde" /> : <Plus className="h-3.5 w-3.5 shrink-0 text-marinho/60" />}
                <span className="min-w-0 flex-1 truncate font-medium">{i.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-cinza">{i.weekly != null ? `${i.weekly}/sem` : ''}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {source.kind !== 'all' && missing.length > 0 && (
        <div className="flex justify-end">
          <button type="button" className="btn-gold min-h-9" disabled={pending} onClick={addAll}>
            <Wand2 className="h-4 w-4" /> Adicionar as {missing.length} que faltam
          </button>
        </div>
      )}
    </div>
  )
}

function SubjectRow({
  s,
  teachers,
  canEdit,
  pending,
  act,
}: {
  s: MontagemSubject
  teachers: MontagemData['teachers']
  canEdit: boolean
  pending: boolean
  act: (fn: () => Promise<Result>, ok?: string) => void
}) {
  const current = teachers.find((t) => t.id === s.teacherId)
  const [showAll, setShowAll] = useState(false)
  // Só quem leciona a disciplina (vínculo); o atual entra sempre. "Ver todos" abre a lista inteira.
  const linked = teachers.filter((t) => t.subjectIds.includes(s.subjectId) || t.id === s.teacherId)
  const options = showAll ? teachers : linked
  return (
    <tr>
      <td>
        <span className="inline-flex items-center gap-2 font-medium text-marinho">
          <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color ?? '#5D6678' }} aria-hidden />
          {s.name}
        </span>
      </td>
      <td>
        <input
          type="number"
          min={1}
          max={40}
          defaultValue={s.weekly}
          disabled={!canEdit || pending}
          className="input min-h-9 w-16 py-1 text-center"
          aria-label={`Aulas por semana de ${s.name}`}
          onBlur={(e) => {
            const v = Number(e.target.value)
            if (v !== s.weekly && v >= 1) act(() => updateClassSubject(s.classSubjectId, v, s.allowDouble))
          }}
        />
      </td>
      <td className="text-center">
        <input
          type="checkbox"
          checked={s.allowDouble}
          disabled={!canEdit || pending}
          aria-label={`Aula dupla em ${s.name}`}
          onChange={(e) => act(() => updateClassSubject(s.classSubjectId, s.weekly, e.target.checked))}
        />
      </td>
      <td>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={cn('input min-h-9 w-auto max-w-[260px] py-1 text-sm', !s.teacherId && 'border-dourado bg-dourado/10')}
            value={s.teacherId ?? ''}
            disabled={!canEdit || pending}
            aria-label={`Professor de ${s.name}`}
            onChange={(e) => {
              const v = e.target.value
              act(() => (v ? assignTeacher(s.classSubjectId, v) : removeAssignment(s.classSubjectId)), v ? 'Professor definido.' : 'Professor removido.')
            }}
          >
            <option value="">{linked.length === 0 && !showAll ? 'Ninguém vinculado a esta disciplina' : 'Sem professor'}</option>
            {options.map((t) => {
              const after = t.id === s.teacherId ? t.load : t.load + s.weekly
              const over = t.maxWeekly != null && after > t.maxWeekly
              const isLinked = t.subjectIds.includes(s.subjectId)
              return (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.maxWeekly ? `${after}/${t.maxWeekly}` : `${after} aulas`}{over ? ' ⚠' : ''}{showAll && !isLinked ? ' (não vinculado)' : ''}
                </option>
              )
            })}
          </select>
          {canEdit && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs text-cinza underline hover:text-marinho" title="Ao escolher alguém de fora da lista, o vínculo com a disciplina é criado">
              {showAll ? 'só vinculados' : `ver todos`}
            </button>
          )}
          {current && current.maxWeekly != null && current.load > current.maxWeekly && (
            <span className="text-xs font-semibold text-vermelho">{current.load}/{current.maxWeekly} no ano</span>
          )}
        </div>
      </td>
      <td>
        <input
          type="text"
          defaultValue={s.groupKey ?? ''}
          placeholder="—"
          disabled={!canEdit || pending}
          className="input min-h-9 w-28 py-1 text-xs uppercase"
          aria-label={`Chave de aula agrupada de ${s.name}`}
          title="Disciplinas com a mesma chave em turmas diferentes acontecem no mesmo horário (ex.: Inglês de duas turmas juntas)."
          onBlur={(e) => {
            const v = e.target.value.trim().toUpperCase() || null
            if (v !== (s.groupKey ?? null)) act(() => setGroupKey(s.classSubjectId, v))
          }}
        />
      </td>
      {canEdit && (
        <td>
          <button
            className="btn-ghost min-h-8 px-2 text-cinza hover:text-vermelho"
            disabled={pending}
            title="Tirar da turma"
            onClick={() => {
              if (confirm(`Tirar ${s.name} da turma?`)) act(() => removeSubjectFromClass(s.classSubjectId), 'Disciplina removida.')
            }}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </td>
      )}
    </tr>
  )
}

// ─── Prévia da grade (dias × aulas) ───────────────────────────────────────────

function GridPreview({ grid }: { grid: MontagemData['grids'][number] }) {
  const days = [...new Set(grid.slots.map((s) => s.day))].sort((a, b) => a - b)
  const orders = [...new Set(grid.slots.map((s) => s.order))].sort((a, b) => a - b)
  const at = new Map(grid.slots.map((s) => [`${s.day}:${s.order}`, s]))
  if (days.length === 0) return null
  return (
    <div className="overflow-x-auto rounded-lg border border-areia-escura">
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-marinho text-white">
            <th className="px-2 py-1 text-left font-medium">Aula</th>
            {days.map((d) => (
              <th key={d} className="px-2 py-1 text-center font-medium">{DAY[d]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o} className="border-t border-areia-escura">
              <td className="bg-areia px-2 py-0.5 font-semibold text-marinho">{o}ª</td>
              {days.map((d) => {
                const s = at.get(`${d}:${o}`)
                if (!s) return <td key={d} className="bg-areia-escura/30" />
                const kind = s.type === 'BREAK' ? 'bg-areia text-cinza italic' : s.type === 'ROUTINE' ? 'bg-teal/10 text-teal-dark' : 'text-marinho'
                return (
                  <td key={d} className={cn('px-2 py-0.5 text-center tabular-nums', kind)}>
                    {s.type === 'LESSON' ? `${s.start}–${s.end}` : (s.label || (s.type === 'BREAK' ? 'Intervalo' : 'Rotina'))}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CopyGridButton({ siblings, pending, onCopy }: { siblings: MontagemData['siblings']; pending: boolean; onCopy: (gridId: string) => void }) {
  const [gid, setGid] = useState(siblings[0]?.gridId ?? '')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className="input min-h-9 w-auto py-1 text-sm" value={gid} onChange={(e) => setGid(e.target.value)} aria-label="Copiar grade de">
        {siblings.map((s) => (
          <option key={s.gridId} value={s.gridId}>
            {s.className} · {s.gridName}{s.vigencia ? ` (${s.vigencia})` : ''} · {s.lessons} aulas
          </option>
        ))}
      </select>
      <button className="btn-outline min-h-9" disabled={pending || !gid} onClick={() => onCopy(gid)}>
        <Copy className="h-4 w-4" /> Copiar grade desta turma
      </button>
    </div>
  )
}

// ─── Copiar tudo de outra turma ───────────────────────────────────────────────

function CopyAllModal({ data, onClose }: { data: MontagemData; onClose: () => void }) {
  const router = useRouter()
  const { cls, others, catalog } = data
  const [sourceId, setSourceId] = useState(others[0]?.id ?? '')
  const [pending, start] = useTransition()
  const source = others.find((o) => o.id === sourceId)
  const names = new Map(catalog.map((c) => [c.id, c.name]))
  const extra = data.subjects.filter((s) => source && !source.subjects.some((x) => x.subjectId === s.subjectId))

  function run() {
    if (!source) return
    start(async () => {
      const r = await copyClassFrom(cls.id, source.id)
      if (!r.success || !r.result) {
        toast.error(r.error ?? 'Não foi possível copiar.')
        return
      }
      const x = r.result
      const parts = [
        x.added && `${x.added} disciplina(s) adicionada(s)`,
        x.updated && `${x.updated} com carga ajustada`,
        x.removed && `${x.removed} removida(s)`,
        x.teachers && `${x.teachers} professor(es) definido(s)`,
        x.homeroom && 'regente igual',
        x.gridCopied && 'grade copiada',
      ].filter(Boolean)
      toast.success(`${cls.name} agora está igual a ${source.name}${parts.length ? `: ${parts.join(', ')}` : ''}.`)
      if (x.keptInUse.length) toast.warning(`Ficaram porque já estão em horários gravados: ${x.keptInUse.join(', ')}.`)
      onClose()
      router.refresh()
    })
  }

  return (
    <Modal open title={`Copiar tudo para ${cls.name}`} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="copy-src">Copiar de</label>
          <select id="copy-src" className="input" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {o.unitName}
                {o.segmentName ? ` · ${o.segmentName}` : ''} · {o.subjects.length} disciplina(s)
              </option>
            ))}
          </select>
        </div>
        {source && (
          <ul className="space-y-1 rounded-lg bg-areia p-3 text-sm text-marinho">
            <li>• As disciplinas e a carga de {cls.name} ficam iguais às de {source.name} ({source.subjects.length}).</li>
            <li>• Cada disciplina recebe o mesmo professor de {source.name}.</li>
            <li>• A regente passa a ser a mesma.</li>
            <li>• A grade é copiada só se {cls.name} não tiver grade ativa na mesma vigência.</li>
            {extra.length > 0 && (
              <li className="text-dourado-escuro">
                • Saem de {cls.name}: {extra.map((s) => names.get(s.subjectId) ?? s.name).join(', ')}.
              </li>
            )}
          </ul>
        )}
        <p className="text-xs text-cinza">Depois dá para ajustar qualquer coisa nos passos. Aulas já colocadas em horários gravados não são apagadas.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={!source || pending} onClick={run}>
            <Copy className="h-4 w-4" /> {pending ? 'Copiando…' : 'Copiar tudo'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

// ─── Peças ───────────────────────────────────────────────────────────────────

function StepMark({ n, state, current, small }: { n: number; state: StepState; current?: boolean; small?: boolean }) {
  const size = small ? 'size-5 text-[10px]' : 'size-7 text-xs'
  if (state === 'done') {
    return (
      <span className={cn('grid shrink-0 place-items-center rounded-full font-bold', size, current ? 'bg-white text-verde' : 'bg-verde text-white')}>
        <Check className={small ? 'h-3 w-3' : 'h-4 w-4'} />
      </span>
    )
  }
  if (state === 'optional') {
    return <span className={cn('grid shrink-0 place-items-center rounded-full font-bold', size, current ? 'bg-white text-marinho' : 'bg-areia-escura text-marinho')}><Circle className={small ? 'h-3 w-3' : 'h-4 w-4'} /></span>
  }
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-bold',
        size,
        current ? 'bg-white text-marinho' : state === 'partial' ? 'bg-dourado text-marinho-escuro' : 'bg-areia-escura text-cinza'
      )}
    >
      {n}
    </span>
  )
}

function Section({ id, title, subtitle, children }: { id?: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-16 space-y-4 p-0">
      <div className="rounded-t-xl border-b-4 border-dourado bg-marinho px-4 py-3 text-white">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-white/80">{subtitle}</p>
      </div>
      <div className="space-y-4 px-4 pb-4">{children}</div>
    </section>
  )
}



