'use client'

import type { CSSProperties, ReactNode } from 'react'
import { Lock, Pin, PinOff, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CellStatus } from './model'

/** Intensidade do fundo das aulas com a cor da disciplina (a borda usa a cor cheia). */
const TINT = 0.2

export function tint(hex: string | null | undefined, opacity = TINT): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return `rgba(33, 47, 92, ${opacity})`
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

export const BREAK_BG = 'repeating-linear-gradient(45deg, #F5F6F8, #F5F6F8 4px, #E1E5EC 4px, #E1E5EC 8px)'
const CLASH_BG = 'repeating-linear-gradient(135deg, rgba(178,59,67,.16), rgba(178,59,67,.16) 5px, rgba(178,59,67,.32) 5px, rgba(178,59,67,.32) 10px)'

/** Um bloquinho de aula — na grade, na paleta e no "fantasma" que acompanha o mouse. */
export function LessonBlock({
  title,
  subtitle,
  color,
  locked,
  flag,
  ghost,
  compact,
  onLock,
  onRemove,
  canEdit,
  grouped,
  extra,
}: {
  title: string
  subtitle?: string | null
  color: string | null
  locked?: boolean
  /** Marca de problema vinda do painel (vermelho = erro, âmbar = aviso). */
  flag?: 'error' | 'warn' | null
  ghost?: boolean
  compact?: boolean
  onLock?: () => void
  onRemove?: () => void
  canEdit?: boolean
  grouped?: boolean
  extra?: ReactNode
}) {
  return (
    <div
      className={cn(
        'group/block relative flex h-full min-h-[52px] flex-col justify-center rounded-md border-l-[3px] px-1.5 py-1 text-left leading-tight select-none',
        compact && 'min-h-[40px]',
        ghost && 'shadow-xl ring-2 ring-marinho/40 rotate-[-1.5deg] bg-white',
        flag === 'error' && 'ring-2 ring-vermelho',
        flag === 'warn' && 'ring-2 ring-amarelo'
      )}
      style={{ background: ghost ? tint(color, 0.35) : tint(color), borderLeftColor: color ?? '#212F5C' }}
    >
      <p className={cn('truncate font-semibold text-marinho', compact ? 'text-[11px]' : 'text-xs')}>{title}</p>
      {subtitle && <p className={cn('truncate text-cinza', compact ? 'text-[10px]' : 'text-[11px]')}>{subtitle}</p>}
      {extra}
      {locked && <Lock className="absolute top-1 right-1 h-3 w-3 text-dourado-escuro" aria-label="Fixada" />}
      {grouped && !locked && (
        <span className="absolute top-0.5 right-1 text-[9px] font-bold text-marinho/60" title="Aula agrupada com outra turma">
          ⫶
        </span>
      )}
      {canEdit && (onLock || onRemove) && (
        <span className="absolute -top-1.5 -right-1 hidden gap-0.5 group-hover/block:flex group-focus-within/block:flex">
          {onLock && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onLock()
              }}
              className="grid size-5 place-items-center rounded-full border border-areia-escura bg-white text-marinho shadow hover:bg-dourado-claro"
              title={locked ? 'Desfixar aula' : 'Fixar aula (não sai do lugar ao completar automaticamente)'}
            >
              {locked ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onRemove()
              }}
              className="grid size-5 place-items-center rounded-full border border-areia-escura bg-white text-cinza shadow hover:bg-vermelho hover:text-white"
              title="Devolver à paleta"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </span>
      )}
    </div>
  )
}

export function BreakCell({ label, time, compact }: { label?: string | null; time?: string | null; compact?: boolean }) {
  return (
    <div
      className={cn('flex h-full flex-col items-center justify-center rounded-md text-[11px] font-medium text-cinza', compact ? 'min-h-[40px]' : 'min-h-[52px]')}
      style={{ background: BREAK_BG }}
    >
      {label || 'Intervalo'}
      {time && <span className="text-[10px] font-normal tabular-nums">{time}</span>}
    </div>
  )
}

export function RoutineCell({ label, who, time, flag, compact }: { label?: string | null; who?: string | null; time?: string | null; flag?: 'error' | 'warn' | null; compact?: boolean }) {
  return (
    <div
      className={cn(
        'flex h-full flex-col items-center justify-center rounded-md border-l-[3px] border-teal bg-teal/10 px-1 text-center text-[11px] font-medium text-teal-dark',
        compact ? 'min-h-[40px]' : 'min-h-[52px]',
        flag === 'error' && 'ring-2 ring-vermelho'
      )}
      title={who ? `${label || 'Rotina'} — ${who}` : undefined}
    >
      {label || 'Rotina'}
      {who && <span className="max-w-full truncate text-[10px] font-normal text-teal-dark/80">{who}</span>}
      {time && <span className="text-[10px] font-normal tabular-nums">{time}</span>}
    </div>
  )
}

/** Fundo/aro da célula conforme o veredito enquanto se arrasta. */
export function statusStyle(status: CellStatus | null, over: boolean): { className: string; style?: CSSProperties } {
  switch (status) {
    case 'free':
      return { className: cn('ring-1 ring-verde/50 bg-verde/10', over && 'ring-2 ring-verde bg-verde/25') }
    case 'swap':
      return { className: cn('ring-1 ring-marinho/40', over && 'ring-2 ring-marinho') }
    case 'clash':
      return { className: cn('ring-1 ring-vermelho/60', over && 'ring-2 ring-vermelho'), style: { background: CLASH_BG } }
    case 'blocked':
      return { className: cn('ring-1 ring-vermelho/60 bg-vermelho/15', over && 'ring-2 ring-vermelho bg-vermelho/25') }
    case 'warn':
      return { className: cn('ring-1 ring-amarelo/60 bg-amarelo/10', over && 'ring-2 ring-amarelo bg-amarelo/20') }
    case 'self':
      return { className: 'ring-2 ring-marinho/30 opacity-60' }
    case 'invalid':
      return { className: 'opacity-40' }
    default:
      return { className: '' }
  }
}

export const STATUS_LABEL: Record<CellStatus, string> = {
  free: 'Livre',
  swap: 'Troca com a aula que está aqui',
  clash: 'Choque',
  blocked: 'Fere restrição obrigatória',
  warn: 'Fere preferência',
  self: 'Posição atual',
  invalid: 'Não dá para colocar aqui',
}
