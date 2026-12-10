'use client'

import { useMemo, type ReactNode } from 'react'
import type React from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { ArrowLeftRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  cellKey,
  DAY_SHORT,
  posKey,
  slotTime,
  type CellRef,
  type CellVerdict,
  type Index,
  type Lesson,
  type StudioClass,
  type StudioSlot,
} from './model'
import { BreakCell, LessonBlock, RoutineCell, statusStyle, STATUS_LABEL } from './blocks'

export type Flag = 'error' | 'warn'

export type GridHandlers = {
  canEdit: boolean
  /** Veredito de cada célula (cellKey) enquanto se arrasta; null fora do arrasto. */
  verdicts: Map<string, CellVerdict> | null
  /** Células com problema (cellKey → gravidade). */
  flags: Map<string, Flag>
  /** Célula destacada ao clicar num problema. */
  focus: string | null
  onLock: (lessonId: string) => void
  onRemove: (lessonId: string) => void
  /** Aula selecionada (clique): alvo dos atalhos de teclado. */
  selected: string | null
  onSelect: (lessonId: string | null) => void
  /** Clique numa célula (vazia ou não): coloca a disciplina "armada" ou move a aula selecionada. classId nulo = visão por professor. */
  onCellClick: (day: number, order: number, classId: string | null) => void
  /** Clique numa aula: com algo armado/selecionado vira colocar/trocar; senão seleciona. */
  onLessonClick: (lessonId: string, cell: CellRef) => void
}

function orderedDays(slots: StudioSlot[]): number[] {
  return Array.from(new Set(slots.map((s) => s.day))).sort((a, b) => a - b)
}

function orderedPeriods(slots: StudioSlot[]): number[] {
  return Array.from(new Set(slots.map((s) => s.order))).sort((a, b) => a - b)
}

/** Horário da linha, se igual em todas as colunas; senão null e cada célula mostra o seu. */
function rowTime(slots: StudioSlot[], order: number): string | null {
  const times = new Set(slots.filter((s) => s.order === order).map(slotTime))
  return times.size === 1 ? [...times][0]! : null
}

function Table({ days, periods, timeOf, renderCell }: { days: number[]; periods: number[]; timeOf: (order: number) => string | null; renderCell: (day: number, order: number, showTime: boolean) => ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-areia-escura bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-marinho text-white">
            <th className="w-20 px-2 py-2 text-left text-xs font-medium">Aula</th>
            {days.map((d) => (
              <th key={d} className="px-1 py-2 text-center text-xs font-medium">
                {DAY_SHORT[d]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((order) => {
            const time = timeOf(order)
            return (
              <tr key={order} className="border-t border-areia-escura">
                <td className="bg-areia px-2 py-1 align-middle text-xs whitespace-nowrap text-cinza">
                  <span className="font-semibold text-marinho">{order}ª</span>
                  <span className="block text-[10px] tabular-nums">{time ?? 'varia'}</span>
                </td>
                {days.map((d) => (
                  <td key={d} className="h-px p-0.5 align-top" style={{ minWidth: 112 }}>
                    {renderCell(d, order, time === null)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Célula de aula: destino de arrasto, com o veredito ao vivo e as marcas de problema. */
function DropCell({
  id,
  cell,
  data,
  verdict,
  flag,
  focused,
  canEdit,
  time,
  onClick,
  children,
}: {
  id: string
  cell: CellRef | null
  data: Record<string, unknown>
  verdict: CellVerdict | null | undefined
  flag: Flag | undefined
  focused: boolean
  canEdit: boolean
  time: string | null
  onClick?: () => void
  children: ReactNode
}) {
  const status = verdict?.status ?? null
  const { setNodeRef, isOver } = useDroppable({ id, data, disabled: !canEdit || status === 'invalid' || status === 'self' })
  const st = statusStyle(status, isOver)
  const title = verdict ? [STATUS_LABEL[verdict.status], ...verdict.reasons].join('\n') : undefined
  return (
    <div
      ref={setNodeRef}
      data-cell={cell ? cellKey(cell) : undefined}
      onClick={onClick}
      className={cn(
        'relative h-full min-h-[52px] rounded-md transition-[box-shadow,background-color] duration-100',
        st.className,
        onClick && verdict && status !== 'invalid' && status !== 'self' && 'cursor-pointer',
        focused && 'ring-4 ring-dourado animate-pulse',
        !verdict && flag === 'error' && 'ring-2 ring-vermelho',
        !verdict && flag === 'warn' && 'ring-2 ring-amarelo'
      )}
      style={st.style}
      title={title}
    >
      {children}
      {status === 'swap' && (
        <span className="pointer-events-none absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-marinho text-white">
          <ArrowLeftRight className="h-3 w-3" />
        </span>
      )}
      {time && <span className="pointer-events-none absolute bottom-0.5 left-1.5 text-[9px] tabular-nums text-cinza/80">{time}</span>}
    </div>
  )
}

function DraggableLesson({ lesson, disabled, selected, onSelect, children }: { lesson: Lesson; disabled: boolean; selected: boolean; onSelect: (e: React.MouseEvent) => void; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `les:${lesson.id}`,
    data: { kind: 'lesson', lessonId: lesson.id, assignmentId: lesson.assignmentId },
    disabled,
  })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className={cn(
        'h-full rounded-md outline-none',
        !disabled && 'cursor-grab active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-marinho',
        isDragging && 'opacity-30',
        selected && 'ring-2 ring-marinho ring-offset-1'
      )}
    >
      {children}
    </div>
  )
}

function Empty({ time }: { time?: string | null }) {
  return <div className="h-full min-h-[52px] rounded-md bg-areia" aria-label={time ? `Vago (${time})` : 'Vago'} />
}

// ─── Grade de uma turma ───────────────────────────────────────────────────────

export function ClassGrid({ cls, lessons, idx, h }: { cls: StudioClass; lessons: Lesson[]; idx: Index; h: GridHandlers }) {
  const days = useMemo(() => orderedDays(cls.slots), [cls.slots])
  const periods = useMemo(() => orderedPeriods(cls.slots), [cls.slots])
  const slotAt = useMemo(() => new Map(cls.slots.map((s) => [posKey(s.day, s.order), s])), [cls.slots])
  const byCell = useMemo(() => {
    const m = new Map<string, Lesson[]>()
    for (const l of lessons) {
      const a = idx.assignmentById.get(l.assignmentId)
      const s = idx.slotById.get(l.slotId)
      if (!a || !s || a.classId !== cls.id) continue
      const k = posKey(l.day, s.order)
      m.set(k, [...(m.get(k) ?? []), l])
    }
    return m
  }, [lessons, idx, cls.id])

  if (!cls.gridId) {
    return (
      <div className="card card-muted border-dashed py-12 text-center text-sm text-cinza">
        <b className="text-marinho">{cls.name}</b> não tem grade horária nesta vigência. Cadastre a grade em Grades horárias.
      </div>
    )
  }

  return (
    <Table
      days={days}
      periods={periods}
      timeOf={(order) => rowTime(cls.slots, order)}
      renderCell={(day, order, showTime) => {
        const slot = slotAt.get(posKey(day, order))
        if (!slot) return <div className="h-full min-h-[52px] rounded-md bg-areia-escura/40" />
        const time = showTime ? slotTime(slot) : null
        if (slot.type === 'BREAK') return <BreakCell label={slot.label} time={time} />
        const cell = { classId: cls.id, day, order }
        const k = cellKey(cell)
        if (slot.type === 'ROUTINE') return <RoutineCell label={slot.label} who={cls.homeroomTeacherName} time={time} flag={h.flags.get(k)} />
        const here = byCell.get(posKey(day, order)) ?? []
        return (
          <DropCell
            id={`cell:${k}`}
            cell={cell}
            data={{ kind: 'cell', classId: cls.id, day, order }}
            verdict={h.verdicts?.get(k)}
            flag={h.flags.get(k)}
            focused={h.focus === k}
            canEdit={h.canEdit}
            time={time}
            onClick={h.canEdit ? () => h.onCellClick(day, order, cls.id) : undefined}
          >
            {here.length === 0 ? (
              <Empty time={time} />
            ) : (
              <div className="flex h-full flex-col gap-0.5">
                {here.map((l) => {
                  const a = idx.assignmentById.get(l.assignmentId)!
                  return (
                    <DraggableLesson
                      key={l.id}
                      lesson={l}
                      disabled={!h.canEdit}
                      selected={h.selected === l.id}
                      onSelect={(e) => {
                        e.stopPropagation()
                        h.onLessonClick(l.id, cell)
                      }}
                    >
                      <LessonBlock
                        title={a.subjectName}
                        subtitle={a.teacherName}
                        color={a.subjectColor}
                        locked={l.locked}
                        grouped={!!a.groupKey}
                        canEdit={h.canEdit}
                        onLock={() => h.onLock(l.id)}
                        onRemove={() => h.onRemove(l.id)}
                        compact={here.length > 1}
                      />
                    </DraggableLesson>
                  )
                })}
              </div>
            )}
          </DropCell>
        )
      }}
    />
  )
}

// ─── Grade de um professor (todas as turmas dele) ─────────────────────────────

export function TeacherGrid({
  teacherId,
  classes,
  lessons,
  idx,
  h,
  draggingClassId,
}: {
  teacherId: string
  /** Turmas em que o professor dá aula ou é regente. */
  classes: StudioClass[]
  lessons: Lesson[]
  idx: Index
  h: GridHandlers
  /** Turma da aula arrastada: a célula (dia, aula) vira a célula dessa turma. */
  draggingClassId: string | null
}) {
  const allSlots = useMemo(() => classes.flatMap((c) => c.slots), [classes])
  const days = useMemo(() => orderedDays(allSlots), [allSlots])
  const periods = useMemo(() => orderedPeriods(allSlots.filter((s) => s.type === 'LESSON' || s.type === 'ROUTINE')), [allSlots])
  const byPos = useMemo(() => {
    const m = new Map<string, Lesson[]>()
    for (const l of lessons) {
      const a = idx.assignmentById.get(l.assignmentId)
      const s = idx.slotById.get(l.slotId)
      if (!a || !s || a.teacherId !== teacherId) continue
      const k = posKey(l.day, s.order)
      m.set(k, [...(m.get(k) ?? []), l])
    }
    return m
  }, [lessons, idx, teacherId])
  const routines = useMemo(() => {
    const m = new Map<string, { slot: StudioSlot; cls: StudioClass }>()
    for (const c of classes) {
      if (c.homeroomTeacherId !== teacherId) continue
      for (const s of c.slots) if (s.type === 'ROUTINE') m.set(posKey(s.day, s.order), { slot: s, cls: c })
    }
    return m
  }, [classes, teacherId])
  const draggingClass = draggingClassId ? idx.classById.get(draggingClassId) : null
  const dragSlotAt = useMemo(
    () => new Map((draggingClass?.slots ?? []).map((s) => [posKey(s.day, s.order), s])),
    [draggingClass]
  )

  if (classes.length === 0) {
    return <div className="card card-muted border-dashed py-12 text-center text-sm text-cinza">Este professor não tem aulas atribuídas neste ano.</div>
  }

  return (
    <Table
      days={days}
      periods={periods}
      timeOf={(order) => rowTime(allSlots.filter((s) => s.type !== 'BREAK'), order)}
      renderCell={(day, order) => {
        const pk = posKey(day, order)
        const here = byPos.get(pk) ?? []
        const routine = routines.get(pk)
        // Célula destino = a célula da turma da aula arrastada nesse dia/aula.
        const targetCell = draggingClass ? { classId: draggingClass.id, day, order } : null
        const targetSlot = draggingClass ? dragSlotAt.get(pk) : undefined
        const k = targetCell ? cellKey(targetCell) : null
        const verdict = k ? h.verdicts?.get(k) : undefined
        const ownCell = here[0] ? (() => { const a = idx.assignmentById.get(here[0]!.assignmentId)!; return { classId: a.classId, day, order } })() : null
        const ownKey = ownCell ? cellKey(ownCell) : null
        const flag = here.map((l) => h.flags.get(cellKey({ classId: idx.assignmentById.get(l.assignmentId)!.classId, day, order }))).find(Boolean)
        const timeLabel = targetSlot ? slotTime(targetSlot) : here[0] ? slotTime(idx.slotById.get(here[0].slotId)!) : null
        return (
          <DropCell
            id={`tcell:${pk}`}
            cell={ownCell}
            data={{ kind: 'tcell', day, order }}
            verdict={draggingClass ? (verdict ?? { status: 'invalid', reasons: [], occupied: false }) : null}
            flag={flag}
            focused={!!ownKey && h.focus === ownKey}
            canEdit={h.canEdit}
            time={timeLabel}
            onClick={h.canEdit ? () => h.onCellClick(day, order, null) : undefined}
          >
            {here.length === 0 && !routine && <Empty />}
            {routine && here.length === 0 && (
              <RoutineCell label={routine.slot.label} who={routine.cls.name} flag={h.flags.get(cellKey({ classId: routine.cls.id, day, order }))} />
            )}
            {here.length > 0 && (
              <div className="flex h-full flex-col gap-0.5">
                {routine && <RoutineCell compact label={routine.slot.label} who={routine.cls.name} flag="error" />}
                {here.map((l) => {
                  const a = idx.assignmentById.get(l.assignmentId)!
                  return (
                    <DraggableLesson
                      key={l.id}
                      lesson={l}
                      disabled={!h.canEdit}
                      selected={h.selected === l.id}
                      onSelect={(e) => {
                        e.stopPropagation()
                        h.onLessonClick(l.id, { classId: a.classId, day, order })
                      }}
                    >
                      <LessonBlock
                        title={a.subjectName}
                        subtitle={idx.classById.get(a.classId)?.name}
                        color={a.subjectColor}
                        locked={l.locked}
                        grouped={!!a.groupKey}
                        canEdit={h.canEdit}
                        onLock={() => h.onLock(l.id)}
                        onRemove={() => h.onRemove(l.id)}
                        compact={here.length > 1 || !!routine}
                        flag={here.length > 1 ? 'error' : null}
                      />
                    </DraggableLesson>
                  )
                })}
              </div>
            )}
          </DropCell>
        )
      }}
    />
  )
}
