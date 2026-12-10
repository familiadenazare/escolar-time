'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ArrowRight, Check, Layers, ListChecks, Loader2, PencilRuler, Plus } from 'lucide-react'
import { toast } from 'sonner'

import type { DraftListItem } from '@/lib/estudio-data'
import type { MontarClass, MontarSegment } from '@/lib/montagem-data'
import { cn } from '@/lib/utils'

type Target = { kind: 'class'; cls: MontarClass; segmentId: string | null } | { kind: 'segment'; seg: MontarSegment }

/**
 * Entrada "Montar horário": 1) escolher o que montar (uma turma ou um segmento inteiro),
 * 2) escolher em que rascunho — e cair no Estúdio já focado nisso.
 */
export function MontarHorario({
  year,
  overview,
  drafts,
  vigencias,
  hasNoVigencia,
}: {
  year: number
  overview: { segments: MontarSegment[]; unassigned: MontarClass[] }
  drafts: DraftListItem[]
  vigencias: string[]
  hasNoVigencia: boolean
}) {
  const router = useRouter()
  const [target, setTarget] = useState<Target | null>(null)
  const [busy, setBusy] = useState(false)
  const allClasses = [...overview.segments.flatMap((s) => s.classes), ...overview.unassigned]
  const ready = allClasses.filter((c) => c.steps >= 4).length

  function focusQuery(t: Target) {
    return t.kind === 'class' ? `turma=${t.cls.id}${t.segmentId ? `&segmento=${t.segmentId}` : ''}` : `segmento=${t.seg.id}`
  }

  function openDraft(id: string) {
    if (!target) return
    router.push(`/dashboard/estudio/${id}?${focusQuery(target)}`)
  }

  async function newDraft() {
    if (!target) return
    setBusy(true)
    try {
      const vig = vigencias[0] ?? (hasNoVigencia ? null : undefined)
      const res = await fetch('/api/estudio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Horário ${year}`, vigencia: vig }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Erro ao criar o rascunho.')
        return
      }
      openDraft(data.id)
    } catch {
      toast.error('Erro de conexão.')
    } finally {
      setBusy(false)
    }
  }

  const ClassCard = ({ c, segmentId }: { c: MontarClass; segmentId: string | null }) => {
    const active = target?.kind === 'class' && target.cls.id === c.id
    const ok = c.steps >= 4
    return (
      <button
        type="button"
        onClick={() => setTarget({ kind: 'class', cls: c, segmentId })}
        className={cn(
          'flex w-full items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left transition hover:border-marinho',
          active ? 'border-marinho ring-2 ring-marinho/20' : 'border-areia-escura'
        )}
      >
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold', ok ? 'bg-verde/15 text-verde' : 'bg-dourado/20 text-dourado-escuro')}>
          {ok ? <Check className="h-4 w-4" /> : `${c.steps}/5`}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-marinho">{c.name}</span>
          <span className="block truncate text-xs text-cinza">
            {c.unitName} · {c.weekly} aulas{c.gridLessons != null ? ` · grade de ${c.gridLessons}` : ' · sem grade'}
            {c.noTeacher > 0 ? ` · ${c.noTeacher} sem professor` : ''}
          </span>
        </span>
        {!ok && (
          <Link href={`/dashboard/cadastros/turmas/${c.id}`} onClick={(e) => e.stopPropagation()} className="btn-ghost min-h-8 shrink-0 px-2 text-xs" title="Completar a montagem da turma">
            <ListChecks className="h-4 w-4" /> completar
          </Link>
        )}
      </button>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Montar horário</h1>
        <p className="mt-1 text-sm text-cinza">
          Escolha uma turma ou um segmento, depois o rascunho, e monte arrastando ou clicando as disciplinas. {ready} de {allClasses.length} turmas de {year} estão prontas (grade, disciplinas e professores).
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="section-title">1 · O que você vai montar?</h2>
        {overview.segments.length === 0 && overview.unassigned.length === 0 && (
          <p className="card card-muted py-8 text-center text-sm text-cinza">Nenhuma turma ativa em {year}. Cadastre as turmas primeiro.</p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {overview.segments.map((seg) => {
            const active = target?.kind === 'segment' && target.seg.id === seg.id
            const okCount = seg.classes.filter((c) => c.steps >= 4).length
            return (
              <div key={seg.id} className={cn('card space-y-2 border-l-4 transition', active && 'ring-2 ring-marinho/20')} style={{ borderLeftColor: seg.color }}>
                <button type="button" onClick={() => setTarget({ kind: 'segment', seg })} className="flex w-full items-center gap-3 text-left">
                  <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', active ? 'bg-marinho text-white' : 'bg-areia text-marinho')}>
                    <Layers className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-marinho">{seg.name} inteiro</span>
                    <span className="block text-xs text-cinza">{seg.classes.length} turmas · {okCount} prontas · passa de turma em turma no Estúdio</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-cinza" />
                </button>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {seg.classes.map((c) => (
                    <ClassCard key={c.id} c={c} segmentId={seg.id} />
                  ))}
                </div>
              </div>
            )
          })}
          {overview.unassigned.length > 0 && (
            <div className="card space-y-2 border-l-4" style={{ borderLeftColor: '#B7791F' }}>
              <p className="font-semibold text-marinho">Sem segmento</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {overview.unassigned.map((c) => (
                  <ClassCard key={c.id} c={c} segmentId={null} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className={cn('space-y-3 transition', !target && 'pointer-events-none opacity-40')}>
        <h2 className="section-title">
          2 · Em qual rascunho?{' '}
          {target && <span className="font-normal text-cinza">— {target.kind === 'class' ? target.cls.name : `${target.seg.name} inteiro`}</span>}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <button type="button" onClick={newDraft} disabled={!target || busy} className="card-acao group text-left">
            <div>
              {busy ? <Loader2 className="mb-2 h-5 w-5 animate-spin" /> : <Plus className="mb-2 h-5 w-5" />}
              <p className="font-semibold">Novo rascunho</p>
              <p className="text-xs opacity-80">Começa vazio: toda a demanda na paleta.</p>
            </div>
            <span className="card-acao-seta"><ArrowRight className="h-4 w-4" /></span>
          </button>
          {drafts.map((d) => (
            <button key={d.id} type="button" onClick={() => openDraft(d.id)} disabled={!target} className="card flex items-start gap-3 border-t-4 border-t-dourado text-left transition hover:border-marinho">
              <PencilRuler className="mt-0.5 h-5 w-5 shrink-0 text-marinho" />
              <span className="min-w-0">
                <span className="block truncate font-semibold text-marinho">{d.name}</span>
                <span className="block text-xs text-cinza">
                  {d.lessons} aula(s) · alterado {format(new Date(d.updated_at), "dd/MM 'às' HH:mm", { locale: ptBR })}
                </span>
                <span className="mt-1 block text-xs font-semibold text-marinho">Continuar aqui →</span>
              </span>
            </button>
          ))}
        </div>
        {drafts.length === 0 && <p className="text-xs text-cinza">Ainda não há rascunho em {year}; o novo rascunho vira o horário do ano quando for publicado.</p>}
      </section>
    </div>
  )
}
