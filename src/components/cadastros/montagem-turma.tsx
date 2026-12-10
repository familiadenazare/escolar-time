'use client'

import { useMemo, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, Circle, Copy, Pencil, PencilRuler, Plus, Trash2, Wand2 } from 'lucide-react'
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
import { applySegmentMatrix, copyGridFromClass, setGroupKey } from '@/app/(dashboard)/dashboard/cadastros/turmas/actions'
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
      { n: 5, label: 'Regente e horário', state: ready ? (cls.homeroomId ? 'done' : 'optional') : 'todo', hint: cls.homeroomName ?? 'sem regente' },
    ]
  }, [cls, activeGrid, subjects, capacity, total, noTeacher])

  const firstOpen = steps.find((s) => s.state === 'todo' || s.state === 'partial')?.n ?? 5
  const [step, setStep] = useState(initialStep ?? firstOpen)
  const [editOpen, setEditOpen] = useState(false)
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

  const done = steps.filter((s) => s.state === 'done' || s.state === 'optional').length

  return (
    <div className="space-y-5">
      <div>
        <Link href="/dashboard/cadastros" className="inline-flex items-center gap-1 text-sm text-cinza hover:text-marinho">
          <ArrowLeft className="h-4 w-4" /> Mapa de cadastros
        </Link>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="page-title flex items-center gap-3">
              <span className="inline-block h-7 w-1.5 rounded-full" style={{ background: cls.segmentColor ?? '#212F5C' }} />
              {cls.name}
            </h1>
            <p className="mt-1 text-sm text-cinza">
              {cls.unitName} · {cls.segmentName ?? 'sem segmento'} · {cls.shift ? SHIFT[cls.shift] : 'sem turno'} · {cls.year}
              {!cls.active && ' · inativa'}
            </p>
          </div>
          <span className={cn('chip', done === 5 ? 'bg-verde/10 text-verde' : 'bg-dourado/20 text-dourado-escuro')}>{done} de 5 passos</span>
        </div>
      </div>

      {/* Barra de passos */}
      <ol className="grid gap-1.5 sm:grid-cols-5" aria-label="Passos da montagem">
        {steps.map((s) => (
          <li key={s.n}>
            <button
              type="button"
              onClick={() => setStep(s.n)}
              aria-current={step === s.n ? 'step' : undefined}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                step === s.n ? 'border-marinho bg-marinho text-white shadow' : 'border-areia-escura bg-white text-marinho hover:border-marinho/50'
              )}
            >
              <StepMark n={s.n} state={s.state} current={step === s.n} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{s.label}</span>
                <span className={cn('block truncate text-[11px]', step === s.n ? 'text-white/80' : 'text-cinza')}>{s.hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {/* Conteúdo do passo */}
      {step === 1 && (
        <Section title="1 · Dados da turma" subtitle="Nome, turno, unidade e segmento. O segmento define a matriz padrão e onde a turma aparece no Mapa.">
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Item label="Nome" value={cls.name} />
            <Item label="Unidade" value={cls.unitName} />
            <Item label="Segmento" value={cls.segmentName ?? 'sem segmento'} warn={!cls.segmentId} />
            <Item label="Turno" value={cls.shift ? SHIFT[cls.shift]! : 'sem turno'} warn={!cls.shift} />
          </dl>
          {canEdit && (
            <button className="btn-outline min-h-9" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Editar dados
            </button>
          )}
          <Next onClick={() => setStep(2)} />
        </Section>
      )}

      {step === 2 && (
        <Section title="2 · Grade horária" subtitle="Os dias e horários de aula da turma. É ela que diz quantas aulas cabem por semana.">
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
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Link href={`/dashboard/grids/new?turma=${cls.id}`} className="btn-outline min-h-9">
                <Plus className="h-4 w-4" /> Nova grade do zero
              </Link>
              {data.siblings.length > 0 && <CopyGridButton siblings={data.siblings} pending={pending} onCopy={(gid) => act(() => copyGridFromClass(gid, cls.id), 'Grade copiada.')} />}
            </div>
          )}
          <Next onClick={() => setStep(3)} />
        </Section>
      )}

      {step === 3 && (
        <Section
          title="3 · Disciplinas e carga"
          subtitle="Uma linha por disciplina: quantas aulas por semana e se pode ter aula dupla. O total precisa bater com a grade."
        >
          <MatrixTable data={data} canEdit={canEdit} pending={pending} act={act} capacity={capacity} total={total} withTeachers={false} />
          <Next onClick={() => setStep(4)} />
        </Section>
      )}

      {step === 4 && (
        <Section title="4 · Professores" subtitle="Quem dá cada disciplina. A carga mostrada é a soma das aulas do professor no ano, contra o limite dele.">
          <MatrixTable data={data} canEdit={canEdit} pending={pending} act={act} capacity={capacity} total={total} withTeachers />
          <Next onClick={() => setStep(5)} />
        </Section>
      )}

      {step === 5 && (
        <Section title="5 · Regente e horário" subtitle="A regente conduz as rotinas da grade (leitura, acolhida…) e não pode estar em aula em outra turma nesses horários.">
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
                    <button type="button" className="text-left hover:underline" onClick={() => setStep(s.n)}>
                      {s.label}: <span className="text-cinza">{s.hint}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {steps.slice(0, 4).every((s) => s.state === 'done') ? (
                <div className="rounded-lg bg-verde/10 p-3 text-sm text-verde">
                  <Check className="mr-1 inline h-4 w-4" /> Tudo certo. A turma entra no próximo rascunho do Estúdio.
                  <Link href="/dashboard/estudio" className="mt-2 flex items-center gap-1 font-semibold underline">
                    <PencilRuler className="h-4 w-4" /> Abrir o Estúdio de horários
                  </Link>
                </div>
              ) : (
                <p className="rounded-lg bg-dourado/15 p-3 text-sm text-dourado-escuro">Complete os passos acima para a turma entrar no horário sem pendências.</p>
              )}
            </div>
          </div>
        </Section>
      )}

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

// ─── Tabela da matriz (passos 3 e 4) ─────────────────────────────────────────

function MatrixTable({
  data,
  canEdit,
  pending,
  act,
  capacity,
  total,
  withTeachers,
}: {
  data: MontagemData
  canEdit: boolean
  pending: boolean
  act: (fn: () => Promise<Result>, ok?: string) => void
  capacity: number | null
  total: number
  withTeachers: boolean
}) {
  const { cls, subjects, teachers, catalog, matrix } = data
  const [newSubject, setNewSubject] = useState('')
  const [newWeekly, setNewWeekly] = useState(2)
  const available = catalog.filter((s) => !subjects.some((x) => x.subjectId === s.id))
  const missingFromMatrix = matrix.filter((m) => !subjects.some((s) => s.subjectId === m.subjectId))
  const diff = capacity === null ? null : total - capacity

  return (
    <div className="space-y-3">
      {canEdit && !withTeachers && cls.segmentId && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-areia-escura bg-areia px-3 py-2 text-sm">
          {matrix.length === 0 ? (
            <>
              <span className="text-cinza">O segmento {cls.segmentName} ainda não tem matriz curricular.</span>
              <Link href={`/dashboard/cadastros/segmentos/${cls.segmentId}`} className="font-semibold text-marinho underline">Montar a matriz</Link>
            </>
          ) : missingFromMatrix.length === 0 ? (
            <span className="text-verde"><Check className="mr-1 inline h-4 w-4" />Todas as disciplinas da matriz de {cls.segmentName} estão na turma.</span>
          ) : (
            <>
              <span className="text-cinza">Faltam {missingFromMatrix.length} disciplina(s) da matriz de {cls.segmentName}: {missingFromMatrix.map((m) => `${m.name} (${m.weekly})`).join(', ')}.</span>
              <button
                className="btn-gold min-h-8 px-3 text-xs"
                disabled={pending}
                onClick={() =>
                  act(async () => {
                    const r = await applySegmentMatrix(cls.id)
                    if (r.success) toast.success(`${r.added ?? 0} disciplina(s) adicionada(s).`)
                    return r
                  })
                }
              >
                <Wand2 className="h-3.5 w-3.5" /> Aplicar a matriz
              </button>
            </>
          )}
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="tabela tabela-compacta">
          <thead>
            <tr>
              <th>Disciplina</th>
              <th className="w-28">Aulas / sem</th>
              {!withTeachers && <th className="w-24">Aula dupla</th>}
              {!withTeachers && <th className="w-36">Agrupada</th>}
              {withTeachers && <th>Professor</th>}
              {canEdit && <th className="w-12" />}
            </tr>
          </thead>
          <tbody>
            {subjects.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-cinza">Nenhuma disciplina nesta turma ainda.</td>
              </tr>
            )}
            {subjects.map((s) => (
              <SubjectRow key={s.classSubjectId} s={s} teachers={teachers} canEdit={canEdit} pending={pending} act={act} withTeachers={withTeachers} />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="font-semibold text-marinho">Total</td>
              <td colSpan={withTeachers ? 2 : 4}>
                <span className={cn('inline-flex items-center gap-2 rounded-md px-2 py-0.5 text-sm font-semibold', diff === 0 ? 'bg-verde/10 text-verde' : diff === null ? 'text-marinho' : 'bg-dourado/20 text-dourado-escuro')}>
                  {total} aulas
                  {capacity !== null && ` · grade comporta ${capacity}`}
                  {diff !== null && diff !== 0 && (diff > 0 ? ` · sobram ${diff}` : ` · faltam ${-diff}`)}
                  {capacity === null && ' · sem grade ativa para comparar'}
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {canEdit && !withTeachers && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className="label" htmlFor="mt-subject">Adicionar disciplina</label>
            <select id="mt-subject" className="input min-h-10" value={newSubject} onChange={(e) => setNewSubject(e.target.value)}>
              <option value="">Escolha…</option>
              {available.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mt-weekly">Aulas / semana</label>
            <input id="mt-weekly" type="number" min={1} max={40} value={newWeekly} onChange={(e) => setNewWeekly(Number(e.target.value))} className="input min-h-10 w-24 text-center" />
          </div>
          <button
            className="btn-primary min-h-10"
            disabled={!newSubject || pending || newWeekly < 1}
            onClick={() => {
              const id = newSubject
              setNewSubject('')
              act(() => addSubjectToClass(cls.id, id, newWeekly, false), 'Disciplina adicionada.')
            }}
          >
            <Plus className="h-4 w-4" /> Adicionar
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
  withTeachers,
}: {
  s: MontagemSubject
  teachers: MontagemData['teachers']
  canEdit: boolean
  pending: boolean
  act: (fn: () => Promise<Result>, ok?: string) => void
  withTeachers: boolean
}) {
  const current = teachers.find((t) => t.id === s.teacherId)
  return (
    <tr>
      <td>
        <span className="inline-flex items-center gap-2 font-medium text-marinho">
          <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color ?? '#5D6678' }} aria-hidden />
          {s.name}
          {s.groupKey && withTeachers && <span className="chip px-1.5 py-0 text-[10px]">agrupada: {s.groupKey}</span>}
        </span>
      </td>
      <td>
        {withTeachers ? (
          <span className="tabular-nums">{s.weekly}</span>
        ) : (
          <input
            type="number"
            min={1}
            max={40}
            defaultValue={s.weekly}
            disabled={!canEdit || pending}
            className="input min-h-9 w-20 py-1 text-center"
            aria-label={`Aulas por semana de ${s.name}`}
            onBlur={(e) => {
              const v = Number(e.target.value)
              if (v !== s.weekly && v >= 1) act(() => updateClassSubject(s.classSubjectId, v, s.allowDouble))
            }}
          />
        )}
      </td>
      {!withTeachers && (
        <td>
          <input
            type="checkbox"
            checked={s.allowDouble}
            disabled={!canEdit || pending}
            aria-label={`Aula dupla em ${s.name}`}
            onChange={(e) => act(() => updateClassSubject(s.classSubjectId, s.weekly, e.target.checked))}
          />
        </td>
      )}
      {!withTeachers && (
        <td>
          <input
            type="text"
            defaultValue={s.groupKey ?? ''}
            placeholder="chave (ex.: ING6)"
            disabled={!canEdit || pending}
            className="input min-h-9 w-32 py-1 text-xs uppercase"
            aria-label={`Chave de aula agrupada de ${s.name}`}
            title="Disciplinas com a mesma chave em turmas diferentes acontecem no mesmo horário (ex.: Inglês de duas turmas juntas)."
            onBlur={(e) => {
              const v = e.target.value.trim().toUpperCase() || null
              if (v !== (s.groupKey ?? null)) act(() => setGroupKey(s.classSubjectId, v))
            }}
          />
        </td>
      )}
      {withTeachers && (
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
              <option value="">Sem professor</option>
              {teachers.map((t) => {
                const after = t.id === s.teacherId ? t.load : t.load + s.weekly
                const over = t.maxWeekly != null && after > t.maxWeekly
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.maxWeekly ? `${after}/${t.maxWeekly}` : `${after} aulas`}{over ? ' ⚠' : ''}
                  </option>
                )
              })}
            </select>
            {current && (
              <span className={cn('text-xs', current.maxWeekly != null && current.load > current.maxWeekly ? 'font-semibold text-vermelho' : 'text-cinza')}>
                {current.load} aulas no ano{current.maxWeekly ? ` de ${current.maxWeekly}` : ''}
              </span>
            )}
          </div>
        </td>
      )}
      {canEdit && (
        <td>
          {!withTeachers && (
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
          )}
        </td>
      )}
    </tr>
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

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="card space-y-4">
      <div>
        <h2 className="text-base font-semibold text-marinho">{title}</h2>
        <p className="text-sm text-cinza">{subtitle}</p>
      </div>
      {children}
    </section>
  )
}

function Item({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-areia px-3 py-2">
      <dt className="text-[11px] font-semibold tracking-wide text-cinza uppercase">{label}</dt>
      <dd className={cn('font-medium', warn ? 'text-dourado-escuro' : 'text-marinho')}>{value}</dd>
    </div>
  )
}

function Next({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex justify-end border-t border-areia-escura pt-3">
      <button type="button" className="btn-primary min-h-9" onClick={onClick}>
        Próximo passo <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  )
}

