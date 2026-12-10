'use client'

import { useDraggable, useDroppable } from '@dnd-kit/core'
import { AlertTriangle, CheckCircle2, GripVertical, Inbox, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { StudioAssignment, StudioUnassigned } from './model'
import { tint } from './blocks'

export type PaletteItem = { a: StudioAssignment; placed: number; /** Texto secundário: professor (visão turma) ou turma (visão professor). */ subtitle: string }

export function Palette({
  title,
  items,
  unassigned,
  canEdit,
  dragging,
  compact,
  armed,
  onArm,
  onEdit,
}: {
  title: string
  items: PaletteItem[]
  unassigned: StudioUnassigned[]
  canEdit: boolean
  /** Está arrastando uma aula da grade: a paleta vira destino para devolvê-la. */
  dragging: boolean
  compact?: boolean
  /** Disciplina "armada" por clique: o próximo clique numa célula a coloca. */
  armed?: string | null
  onArm?: (assignmentId: string | null) => void
  /** Abre o card de professor e carga da disciplina (class_subjects.id) sem sair do Estúdio. */
  onEdit?: (classSubjectId: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: 'palette', data: { kind: 'palette' }, disabled: !dragging })
  const total = items.reduce((n, i) => n + i.a.weekly, 0)
  const placed = items.reduce((n, i) => n + Math.min(i.placed, i.a.weekly), 0)
  const pct = total ? Math.round((placed / total) * 100) : 0

  return (
    <aside
      ref={setNodeRef}
      className={cn(
        'card flex flex-col gap-3 p-3 transition',
        dragging && 'border-dashed border-marinho/40',
        isOver && 'border-vermelho bg-vermelho/5'
      )}
      aria-label="Paleta de aulas"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title truncate">{title}</h2>
          <span className="text-xs tabular-nums text-cinza">{placed}/{total}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-areia-escura" aria-hidden>
          <div className={cn('h-full rounded-full transition-all', pct === 100 ? 'bg-verde' : 'bg-dourado')} style={{ width: `${pct}%` }} />
        </div>
      </div>

      {dragging && (
        <div className={cn('flex items-center gap-2 rounded-lg border border-dashed px-2 py-2 text-xs', isOver ? 'border-vermelho text-vermelho' : 'border-marinho/30 text-cinza')}>
          <Inbox className="h-4 w-4 shrink-0" /> Solte aqui para devolver à paleta
        </div>
      )}

      {items.length === 0 && unassigned.length === 0 && <p className="text-xs text-cinza">Nenhuma disciplina atribuída.</p>}

      <ul className={cn('flex gap-1.5', compact ? 'flex-row flex-wrap' : 'flex-col')}>
        {items.map((it) => (
          <PaletteChip key={it.a.id} item={it} canEdit={canEdit} compact={compact} armed={armed === it.a.id} onArm={onArm} onEdit={onEdit} />
        ))}
        {unassigned.map((u) => (
          <li key={u.classSubjectId} className={cn(compact && 'w-auto')}>
            <button
              type="button"
              disabled={!canEdit || !onEdit}
              onClick={() => onEdit?.(u.classSubjectId)}
              className="flex w-full items-center gap-2 rounded-md border border-dashed border-amarelo/60 bg-amarelo/5 px-2 py-1.5 text-left text-xs text-amarelo transition enabled:cursor-pointer enabled:hover:border-amarelo enabled:hover:bg-amarelo/10"
              title={canEdit ? 'Clique para escolher o professor e a carga' : 'Sem professor'}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {u.subjectName} <span className="opacity-80">· {u.weekly} aulas · sem professor</span>
              </span>
              {canEdit && <span className="shrink-0 font-semibold underline">atribuir</span>}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}

function PaletteChip({ item, canEdit, compact, armed, onArm, onEdit }: { item: PaletteItem; canEdit: boolean; compact?: boolean; armed: boolean; onArm?: (id: string | null) => void; onEdit?: (classSubjectId: string) => void }) {
  const { a, placed, subtitle } = item
  const remaining = a.weekly - placed
  const done = remaining <= 0
  const over = remaining < 0
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `pal:${a.id}`,
    data: { kind: 'palette', assignmentId: a.id },
    disabled: !canEdit || done,
  })
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => {
        if (!canEdit || done || !onArm) return
        onArm(armed ? null : a.id)
      }}
      className={cn(
        'flex items-center gap-2 rounded-md border-l-[3px] px-2 py-1.5 text-xs outline-none transition',
        compact ? 'min-w-[150px]' : 'w-full',
        done ? 'opacity-55' : canEdit && 'cursor-grab active:cursor-grabbing hover:shadow-md focus-visible:ring-2 focus-visible:ring-marinho',
        isDragging && 'opacity-40',
        over && 'ring-2 ring-vermelho',
        armed && 'ring-2 ring-marinho ring-offset-1 shadow-md'
      )}
      style={{ background: tint(a.subjectColor, 0.18), borderLeftColor: a.subjectColor ?? '#212F5C' }}
      title={done ? `${a.subjectName}: todas as ${a.weekly} aulas colocadas` : armed ? 'Clique numa célula da grade para colocar (Esc cancela)' : `Arraste para a grade ou clique e depois clique na célula — faltam ${remaining}`}
    >
      {!done && canEdit ? <GripVertical className="h-3.5 w-3.5 shrink-0 text-marinho/40" /> : <CheckCircle2 className={cn('h-3.5 w-3.5 shrink-0', over ? 'text-vermelho' : 'text-verde')} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-marinho">
          {a.subjectName}
          {a.groupKey && <span className="ml-1 font-normal text-marinho/60" title="Aula agrupada com outra turma">⫶</span>}
        </span>
        <span className="block truncate text-[11px] text-cinza">{subtitle}</span>
      </span>
      <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums', done ? 'bg-verde/15 text-verde' : 'bg-white/80 text-marinho')}>
        {placed}/{a.weekly}
      </span>
      {canEdit && onEdit && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onEdit(a.classSubjectId)
          }}
          className="shrink-0 rounded p-0.5 text-marinho/50 hover:bg-white hover:text-marinho"
          title="Professor e carga desta disciplina"
          aria-label={`Editar ${a.subjectName}`}
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
    </li>
  )
}
