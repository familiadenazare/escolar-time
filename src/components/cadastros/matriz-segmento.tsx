'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Plus, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { applySegmentMatrixToClasses, removeSegmentSubject, upsertSegmentSubject } from '@/app/(dashboard)/dashboard/segments/actions'
import type { SegmentMatrixData } from '@/lib/montagem-data'
import { cn } from '@/lib/utils'

export function MatrizSegmento({ data, year }: { data: SegmentMatrixData; year: number }) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [newSubject, setNewSubject] = useState('')
  const [newWeekly, setNewWeekly] = useState(2)
  const total = data.rows.reduce((n, r) => n + r.weekly, 0)
  const available = data.catalog.filter((s) => !data.rows.some((r) => r.subjectId === s.id))
  const toApply = data.classes.filter((c) => c.missing > 0)

  function act(fn: () => Promise<{ success: boolean; error?: string }>, ok?: string) {
    start(async () => {
      const r = await fn()
      if (!r.success) toast.error(r.error ?? 'Não foi possível salvar.')
      else {
        if (ok) toast.success(ok)
        router.refresh()
      }
    })
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/dashboard/cadastros?tipo=segmentos" className="inline-flex items-center gap-1 text-sm text-cinza hover:text-marinho">
          <ArrowLeft className="h-4 w-4" /> Segmentos
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-3">
          <span className="inline-block h-6 w-1.5 rounded-full" style={{ background: data.segment.color }} />
          Matriz curricular · {data.segment.name}
        </h1>
        <p className="mt-1 text-sm text-cinza">
          As disciplinas e a carga semanal padrão de toda turma deste segmento. Ao montar uma turma, “aplicar a matriz” preenche isto de uma vez; depois só falta escolher os professores.
        </p>
      </div>

      <div className="card p-0">
        <table className="tabela tabela-compacta">
          <thead>
            <tr>
              <th>Disciplina</th>
              <th className="w-32">Aulas / semana</th>
              <th className="w-28">Aula dupla</th>
              {canEdit && <th className="w-12" />}
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-sm text-cinza">Nenhuma disciplina na matriz ainda. Adicione abaixo.</td>
              </tr>
            )}
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <span className="inline-flex items-center gap-2 font-medium text-marinho">
                    <i className="h-2.5 w-2.5 rounded-sm" style={{ background: r.color ?? '#5D6678' }} aria-hidden />
                    {r.name}
                  </span>
                </td>
                <td>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    defaultValue={r.weekly}
                    disabled={!canEdit || pending}
                    className="input min-h-9 w-20 py-1 text-center"
                    aria-label={`Aulas por semana de ${r.name}`}
                    onBlur={(e) => {
                      const v = Number(e.target.value)
                      if (v !== r.weekly && v >= 1) act(() => upsertSegmentSubject(data.segment.id, r.subjectId, v, r.allowDouble))
                    }}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={r.allowDouble}
                    disabled={!canEdit || pending}
                    aria-label={`Aula dupla em ${r.name}`}
                    onChange={(e) => act(() => upsertSegmentSubject(data.segment.id, r.subjectId, r.weekly, e.target.checked))}
                  />
                </td>
                {canEdit && (
                  <td>
                    <button className="btn-ghost min-h-8 px-2 text-cinza hover:text-vermelho" disabled={pending} title="Tirar da matriz" onClick={() => act(() => removeSegmentSubject(r.id))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="font-semibold text-marinho">Total</td>
              <td className="text-center font-semibold text-marinho">{total} aulas</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>

      {canEdit && (
        <div className="card flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className="label" htmlFor="ms-subject">Adicionar disciplina</label>
            <select id="ms-subject" className="input min-h-10" value={newSubject} onChange={(e) => setNewSubject(e.target.value)}>
              <option value="">Escolha…</option>
              {available.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ms-weekly">Aulas / semana</label>
            <input id="ms-weekly" type="number" min={1} max={40} value={newWeekly} onChange={(e) => setNewWeekly(Number(e.target.value))} className="input min-h-10 w-24 text-center" />
          </div>
          <button
            className="btn-primary min-h-10"
            disabled={!newSubject || pending || newWeekly < 1}
            onClick={() =>
              act(
                () => upsertSegmentSubject(data.segment.id, newSubject, newWeekly, false),
                'Disciplina adicionada à matriz.'
              )
            }
          >
            <Plus className="h-4 w-4" /> Adicionar
          </button>
        </div>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title">Turmas de {data.segment.name} em {year}</h2>
            <p className="text-xs text-cinza">Aplicar a matriz só acrescenta o que falta em cada turma; não mexe no que já está lá.</p>
          </div>
          {canEdit && data.rows.length > 0 && (
            <button
              className="btn-gold min-h-9"
              disabled={pending || toApply.length === 0}
              title={toApply.length === 0 ? 'Todas as turmas já têm a matriz completa.' : undefined}
              onClick={() => {
                if (!confirm(`Aplicar a matriz a ${toApply.length} turma(s) de ${year}?`)) return
                act(async () => {
                  const r = await applySegmentMatrixToClasses(data.segment.id, year)
                  if (r.success) toast.success(`${r.added ?? 0} disciplina(s) adicionada(s).`)
                  return r
                })
              }}
            >
              <Wand2 className="h-4 w-4" /> Aplicar a {toApply.length} turma(s)
            </button>
          )}
        </div>
        {data.classes.length === 0 ? (
          <p className="text-sm text-cinza">Nenhuma turma neste segmento em {year}.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.classes.map((c) => (
              <li key={c.id}>
                <Link href={`/dashboard/cadastros/turmas/${c.id}?passo=3`} className={cn('flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm hover:border-marinho', c.missing > 0 ? 'border-dourado/50 bg-dourado/5' : 'border-areia-escura bg-white')}>
                  <span>
                    <span className="block font-medium text-marinho">{c.name}</span>
                    <span className="block text-xs text-cinza">{c.unitName} · {c.subjects} disciplina(s)</span>
                  </span>
                  {c.missing > 0 ? <span className="chip bg-dourado/20 text-dourado-escuro">faltam {c.missing}</span> : <Check className="h-4 w-4 text-verde" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
