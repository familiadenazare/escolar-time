'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Info, Loader2, OctagonX, Sparkles } from 'lucide-react'
import type { SolutionValidationResult } from '@/engine/solution-validator'
import { cn } from '@/lib/utils'
import type { CellRef, Problem, ProblemSummary } from './model'

/** Violações do motor que o navegador já mostra por conta própria (não repetir). */
const CLIENT_SIDE = new Set(['TEACHER_CLASH', 'ROUTINE_CLASH', 'TEACHER_UNAVAILABLE', 'LESSON_COUNT', 'CLASS_CLASH'])

export type ServerCheck =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'done'; result: SolutionValidationResult | null; error?: string }

export function ProblemsPanel({
  problems,
  summary,
  onlyCurrent,
  setOnlyCurrent,
  currentLabel,
  server,
  onGo,
  onAssign,
}: {
  problems: Problem[]
  summary: ProblemSummary
  onlyCurrent: boolean
  setOnlyCurrent: (v: boolean) => void
  currentLabel: string | null
  server: ServerCheck
  onGo: (cells: CellRef[], classId?: string, teacherId?: string) => void
  /** "Sem professor": abre o card de atribuição da disciplina (class_subjects.id). */
  onAssign?: (classSubjectId: string) => void
}) {
  const [showSoft, setShowSoft] = useState(false)
  const engineHard = server.state === 'done' ? (server.result?.hardViolations ?? []).filter((v) => !CLIENT_SIDE.has(v.type)) : []
  const soft = server.state === 'done' ? (server.result?.softViolations ?? []) : []
  const score = server.state === 'done' ? server.result?.score : undefined
  const clean = summary.errors === 0 && summary.warnings === 0 && summary.missing === 0 && engineHard.length === 0

  return (
    <aside className="card flex flex-col gap-3 p-3" aria-label="Problemas ao vivo">
      <div>
        <h2 className="section-title">Problemas · ao vivo</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Pill tone={summary.errors + engineHard.length > 0 ? 'error' : 'ok'} label={`${summary.errors + engineHard.length} erro(s)`} />
          <Pill tone={summary.warnings > 0 ? 'warn' : 'ok'} label={`${summary.warnings} aviso(s)`} />
          <Pill tone={summary.missing > 0 ? 'info' : 'ok'} label={`${summary.missing} faltando`} />
          {score != null && <Pill tone={score >= 80 ? 'ok' : score >= 60 ? 'warn' : 'error'} label={`nota ${Math.round(score)}`} />}
        </div>
      </div>

      {currentLabel && (
        <label className="flex cursor-pointer items-center gap-2 text-xs text-cinza">
          <input type="checkbox" checked={onlyCurrent} onChange={(e) => setOnlyCurrent(e.target.checked)} />
          Só {currentLabel}
        </label>
      )}

      {clean && (
        <div className="flex items-center gap-2 rounded-lg bg-verde/10 px-3 py-2 text-sm text-verde">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> Nenhum problema. Pode publicar.
        </div>
      )}

      <ul className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto lg:max-h-[calc(100vh-280px)]">
        {engineHard.map((v, i) => (
          <ProblemRow
            key={`eng:${i}`}
            severity="error"
            title={ENGINE_TITLE[v.type] ?? v.type}
            detail={v.description}
            onClick={v.cells.length ? () => onGo(v.cells.map((c) => ({ classId: c.classGroupId, day: c.day, order: c.slotOrder })), v.cells[0]?.classGroupId, v.teacherId) : undefined}
          />
        ))}
        {problems.map((p) => (
          <ProblemRow
            key={p.key}
            severity={p.severity}
            title={p.title}
            detail={p.detail}
            onClick={
              p.kind === 'no-teacher' && onAssign
                ? () => onAssign(p.key.slice(3))
                : p.cells.length || p.classId
                  ? () => onGo(p.cells, p.classId, p.teacherId)
                  : undefined
            }
          />
        ))}
      </ul>

      <div className="border-t border-areia-escura pt-2 text-xs text-cinza">
        {server.state === 'checking' && (
          <span className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Conferindo as regras do motor…</span>
        )}
        {server.state === 'idle' && <span className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> As regras do motor são conferidas a cada salvamento.</span>}
        {server.state === 'done' && server.error && <span className="text-vermelho">Não deu para conferir as regras do motor: {server.error}</span>}
        {server.state === 'done' && !server.error && (
          <>
            {soft.length === 0 ? (
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-verde" /> Regras do motor conferidas{server.result ? '' : ' (sem aulas ainda)'}.</span>
            ) : (
              <>
                <button type="button" onClick={() => setShowSoft((s) => !s)} className="flex w-full items-center justify-between text-left text-amarelo">
                  <span>{soft.length} preferência(s) não atendida(s) pelo motor</span>
                  <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showSoft && 'rotate-180')} />
                </button>
                {showSoft && (
                  <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
                    {soft.map((v, i) => (
                      <li key={i} className="text-[11px] text-amarelo">• {v.description}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  )
}

const ENGINE_TITLE: Record<string, string> = {
  MAX_LESSONS_PER_DAY: 'Máximo de aulas por dia',
  MAX_CONSECUTIVE: 'Máximo de aulas seguidas',
  GROUP_SPLIT: 'Aula agrupada separada',
  FIXED_DAY: 'Dia fixo não respeitado',
  UNKNOWN_ASSIGNMENT: 'Atribuição que não existe mais',
  INVALID_SLOT: 'Aula fora da grade atual',
}

function Pill({ tone, label }: { tone: 'error' | 'warn' | 'info' | 'ok'; label: string }) {
  return (
    <span
      className={cn(
        'chip',
        tone === 'error' && 'bg-vermelho/10 text-vermelho',
        tone === 'warn' && 'bg-amarelo/10 text-amarelo',
        tone === 'info' && 'bg-marinho/10 text-marinho',
        tone === 'ok' && 'bg-verde/10 text-verde'
      )}
    >
      {label}
    </span>
  )
}

function ProblemRow({ severity, title, detail, onClick }: { severity: 'error' | 'warn' | 'info'; title: string; detail: string; onClick?: () => void }) {
  const Icon = severity === 'error' ? OctagonX : severity === 'warn' ? AlertTriangle : Info
  const inner = (
    <>
      <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', severity === 'error' ? 'text-vermelho' : severity === 'warn' ? 'text-amarelo' : 'text-marinho/60')} />
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-marinho">{title}</span>
        <span className="block text-[11px] text-cinza">{detail}</span>
      </span>
    </>
  )
  const cls = cn(
    'flex w-full items-start gap-2 rounded-lg border-l-[3px] px-2 py-1.5 text-left',
    severity === 'error' ? 'border-vermelho bg-vermelho/5' : severity === 'warn' ? 'border-amarelo bg-amarelo/5' : 'border-marinho/30 bg-areia'
  )
  return (
    <li>
      {onClick ? (
        <button type="button" onClick={onClick} className={cn(cls, 'cursor-pointer hover:brightness-95')} title="Ir para a célula">
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  )
}
