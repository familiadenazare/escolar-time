'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ArrowRight, Copy, FilePlus2, PencilRuler, Trash2, Wand2 } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Modal } from '@/components/ui/modal'
import type { DraftListItem } from '@/lib/estudio-data'
import { cn } from '@/lib/utils'

type Completed = { id: string; name: string; created_at: string; score: number | null; is_baseline: boolean }

const NO_VIGENCIA = '__none__'

export function EstudioHome({
  year,
  drafts,
  completed,
  vigencias,
  hasNoVigencia,
}: {
  year: number
  drafts: DraftListItem[]
  completed: Completed[]
  vigencias: string[]
  hasNoVigencia: boolean
}) {
  const canEdit = useCanEdit()
  const router = useRouter()
  const [open, setOpen] = useState<null | 'zero' | 'copia'>(null)
  const [name, setName] = useState('')
  const [from, setFrom] = useState(completed[0]?.id ?? '')
  const [vigencia, setVigencia] = useState(vigencias[0] ?? (hasNoVigencia ? NO_VIGENCIA : ''))
  const [busy, setBusy] = useState<string | null>(null)

  async function create() {
    if (!name.trim()) {
      toast.error('Dê um nome ao rascunho.')
      return
    }
    setBusy('create')
    try {
      const res = await fetch('/api/estudio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          fromScheduleId: open === 'copia' ? from || undefined : undefined,
          vigencia: open === 'zero' ? (vigencia === '' ? undefined : vigencia === NO_VIGENCIA ? null : vigencia) : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Erro ao criar o rascunho.')
        return
      }
      router.push(`/dashboard/estudio/${data.id}`)
    } catch {
      toast.error('Erro de conexão.')
    } finally {
      setBusy(null)
    }
  }

  async function remove(d: DraftListItem) {
    if (!confirm(`Excluir o rascunho "${d.name}"? Ele vai para o histórico de apagados.`)) return
    setBusy(d.id)
    try {
      const res = await fetch(`/api/schedule/${d.id}`, { method: 'DELETE' })
      if (!res.ok) {
        toast.error('Erro ao excluir o rascunho.')
        return
      }
      toast.success('Rascunho excluído.')
      router.refresh()
    } finally {
      setBusy(null)
    }
  }

  function openModal(kind: 'zero' | 'copia') {
    setName(kind === 'copia' ? `${completed.find((c) => c.id === from)?.name ?? 'Horário'} (ajustes)` : `Horário ${year}`)
    setOpen(kind)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Estúdio de horários</h1>
        <p className="mt-1 text-sm text-cinza">
          Monte e simule o horário de <b className="text-marinho">{year}</b> arrastando as aulas. Os choques aparecem na hora e o rascunho salva sozinho.
        </p>
      </div>

      {canEdit && (
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" onClick={() => openModal('zero')} className="card-acao group text-left">
            <div>
              <FilePlus2 className="mb-2 h-5 w-5" />
              <p className="font-semibold">Montar do zero</p>
              <p className="text-xs opacity-80">Grade vazia e toda a demanda na paleta.</p>
            </div>
            <span className="card-acao-seta"><ArrowRight className="h-4 w-4" /></span>
          </button>
          <button
            type="button"
            onClick={() => openModal('copia')}
            disabled={completed.length === 0}
            className={cn('card-acao group text-left', completed.length === 0 && 'opacity-50 hover:translate-y-0 hover:border-marinho/25 hover:bg-white hover:text-marinho hover:shadow-none')}
            title={completed.length === 0 ? 'Ainda não há horário concluído neste ano.' : undefined}
          >
            <div>
              <Copy className="mb-2 h-5 w-5" />
              <p className="font-semibold">Partir de um horário</p>
              <p className="text-xs opacity-80">Copia um horário concluído e deixa mexer.</p>
            </div>
            <span className="card-acao-seta"><ArrowRight className="h-4 w-4" /></span>
          </button>
          <Link href="/dashboard/generate" className="card-acao group">
            <div>
              <Wand2 className="mb-2 h-5 w-5" />
              <p className="font-semibold">Gerar automático</p>
              <p className="text-xs opacity-80">O motor monta; depois você ajusta aqui.</p>
            </div>
            <span className="card-acao-seta"><ArrowRight className="h-4 w-4" /></span>
          </Link>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="section-title">Rascunhos em andamento</h2>
        {drafts.length === 0 ? (
          <div className="card card-muted border-dashed py-10 text-center text-sm text-cinza">
            Nenhum rascunho em {year}. {canEdit ? 'Comece do zero ou parta de um horário concluído.' : ''}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {drafts.map((d) => (
              <div key={d.id} className="card flex flex-col gap-3 border-t-4 border-t-dourado">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-marinho">{d.name}</p>
                    <p className="text-xs text-cinza">
                      {d.parent_name ? `a partir de ${d.parent_name}` : 'montado do zero'}
                    </p>
                  </div>
                  <span className="chip bg-dourado-claro text-dourado-escuro">rascunho</span>
                </div>
                <p className="text-xs text-cinza">
                  {d.lessons} aula(s) colocada(s) · alterado {format(new Date(d.updated_at), "dd/MM 'às' HH:mm", { locale: ptBR })}
                  {d.author ? ` · ${d.author}` : ''}
                </p>
                <div className="mt-auto flex items-center gap-2">
                  <Link href={`/dashboard/estudio/${d.id}`} className="btn-primary min-h-9 flex-1 py-1.5">
                    <PencilRuler className="h-4 w-4" /> {canEdit ? 'Abrir no Estúdio' : 'Ver'}
                  </Link>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => remove(d)}
                      disabled={busy === d.id}
                      className="btn-ghost min-h-9 px-2 py-1.5 text-cinza hover:text-vermelho"
                      title="Excluir rascunho"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={open !== null} title={open === 'copia' ? 'Partir de um horário' : 'Montar do zero'} onClose={() => setOpen(null)}>
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="draft-name">Nome do rascunho</label>
            <input id="draft-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {open === 'copia' && (
            <div>
              <label className="label" htmlFor="draft-from">Horário de origem</label>
              <select id="draft-from" className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
                {completed.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.is_baseline ? ' (base)' : ''} — {format(new Date(c.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-cinza">As aulas são copiadas; o original continua como está até você publicar.</p>
            </div>
          )}
          {open === 'zero' && (vigencias.length > 0 || hasNoVigencia) && (
            <div>
              <label className="label" htmlFor="draft-vig">Vigência das grades</label>
              <select id="draft-vig" className="input" value={vigencia} onChange={(e) => setVigencia(e.target.value)}>
                {vigencias.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
                {hasNoVigencia && <option value={NO_VIGENCIA}>Grades sem vigência</option>}
              </select>
              <p className="mt-1 text-xs text-cinza">Cada turma entra com a grade ativa dessa vigência.</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setOpen(null)}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={create} disabled={busy === 'create'}>
              {busy === 'create' ? 'Criando…' : 'Abrir no Estúdio'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
