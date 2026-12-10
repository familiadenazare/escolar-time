'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Drawer } from '@/components/ui/drawer'
import { assignTeacher, removeAssignment, updateClassSubject } from '@/app/(dashboard)/dashboard/assignments/actions'
import { cn } from '@/lib/utils'
import type { StudioData } from './model'

/** Professor e carga de uma disciplina da turma, sem sair do Estúdio. */
export function AssignCard({ classSubjectId, data, onClose }: { classSubjectId: string; data: StudioData; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const a = data.assignments.find((x) => x.classSubjectId === classSubjectId)
  const u = data.unassigned.find((x) => x.classSubjectId === classSubjectId)
  const subjectId = a?.subjectId ?? u?.subjectId ?? null
  const subjectName = a?.subjectName ?? u?.subjectName ?? 'Disciplina'
  const cls = data.classes.find((c) => c.id === (a?.classId ?? u?.classId))
  const currentTeacher = a?.teacherId ?? null

  const [weekly, setWeekly] = useState(a?.weekly ?? u?.weekly ?? 2)
  const [allowDouble, setAllowDouble] = useState(a?.allowDouble ?? false)
  const [filter, setFilter] = useState('')
  const [showAll, setShowAll] = useState(false)
  const changedLoad = weekly !== (a?.weekly ?? u?.weekly) || allowDouble !== (a?.allowDouble ?? false)

  // Só quem leciona a disciplina (vínculo); "ver todos" abre a lista inteira e, ao escolher, cria o vínculo.
  const linked = data.teachers.filter((t) => (subjectId && t.subjectIds.includes(subjectId)) || t.id === currentTeacher)
  const term = filter.trim().toLowerCase()
  const list = (showAll ? data.teachers : linked).filter((t) => t.name.toLowerCase().includes(term))

  function act(fn: () => Promise<{ success: boolean; error?: string }>, ok: string, close = false) {
    start(async () => {
      const r = await fn()
      if (!r.success) {
        toast.error(r.error ?? 'Não foi possível salvar.')
        return
      }
      toast.success(ok)
      router.refresh()
      if (close) onClose()
    })
  }

  return (
    <Drawer open title={subjectName} subtitle={`${cls?.name ?? 'Turma'} · professor e carga`} onClose={onClose}>
      <div className="space-y-5">
        <section className="space-y-2">
          <p className="label mb-0">Professor</p>
          {currentTeacher ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-areia px-3 py-2 text-sm">
              <span className="font-semibold text-marinho">{a?.teacherName}</span>
              <button className="btn-ghost min-h-8 px-2 text-xs text-vermelho" disabled={pending} onClick={() => act(() => removeAssignment(classSubjectId), 'Professor removido.')}>
                remover
              </button>
            </div>
          ) : (
            <p className="rounded-lg bg-dourado/15 px-3 py-2 text-sm font-semibold text-dourado-escuro">Sem professor. Escolha abaixo.</p>
          )}
          <input type="search" className="input min-h-9" placeholder="Filtrar professores…" aria-label="Filtrar professores" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <ul className="max-h-64 divide-y divide-areia-escura overflow-y-auto rounded-lg border border-areia-escura">
            {list.map((t) => {
              const current = t.id === currentTeacher
              const after = t.load + (current ? 0 : weekly)
              const over = t.maxWeekly != null && after > t.maxWeekly
              const isLinked = !!subjectId && t.subjectIds.includes(subjectId)
              return (
                <li key={t.id}>
                  <button
                    disabled={pending || current}
                    onClick={() => act(() => assignTeacher(classSubjectId, t.id), `${t.name} dá ${subjectName} em ${cls?.name ?? 'turma'}.`, !changedLoad)}
                    className={cn('flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-areia disabled:cursor-default', current && 'bg-marinho/5')}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-marinho">
                        {t.name}
                        {current && <span className="ml-1.5 text-xs text-cinza">(atual)</span>}
                        {showAll && !isLinked && <span className="ml-1.5 text-xs text-dourado-escuro">(não vinculado)</span>}
                      </span>
                      <span className={cn('block text-xs', over ? 'font-semibold text-vermelho' : 'text-cinza')}>
                        {t.load} aulas/sem hoje{!current && ` → ${after} com esta`}
                        {t.maxWeekly != null && ` · limite ${t.maxWeekly}`}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
            {list.length === 0 && (
              <li className="px-3 py-3 text-sm text-cinza">{showAll || term ? 'Nenhum professor com esse nome.' : `Ninguém vinculado a ${subjectName} ainda.`}</li>
            )}
          </ul>
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs text-cinza underline hover:text-marinho">
            {showAll ? `Só vinculados a ${subjectName} (${linked.length})` : `Ver todos os professores (${data.teachers.length})`}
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
              <input type="checkbox" checked={allowDouble} onChange={(e) => setAllowDouble(e.target.checked)} /> pode ter aula dupla
            </label>
            <button
              className="btn-primary min-h-9"
              disabled={pending || !changedLoad || weekly < 1}
              onClick={() => act(() => updateClassSubject(classSubjectId, weekly, allowDouble), 'Carga atualizada.', true)}
            >
              Salvar carga
            </button>
          </div>
          <p className="text-xs text-cinza">Aulas já colocadas na grade continuam; a paleta recalcula quantas faltam.</p>
        </section>
      </div>
    </Drawer>
  )
}
