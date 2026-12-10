'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, CloudOff, Columns2, Loader2, MousePointerClick, Redo2, Send, Undo2, Users, School, Wand2, X } from 'lucide-react'
import { toast } from 'sonner'

import { useCanEdit } from '@/components/auth/can-edit'
import { Modal } from '@/components/ui/modal'
import type { SolutionValidationResult } from '@/engine/solution-validator'
import { cn } from '@/lib/utils'
import {
  buildIndex,
  cellKey,
  cellVerdict,
  findProblems,
  moveLesson,
  placeLesson,
  placedCount,
  removeLesson,
  summarize,
  toggleLock,
  toPlaced,
  type CellRef,
  type CellVerdict,
  type DragItem,
  type Lesson,
  type Result,
  type StudioClass,
  type StudioData,
} from './model'
import { LessonBlock } from './blocks'
import { Palette, type PaletteItem } from './palette'
import { ClassGrid, TeacherGrid, type Flag } from './grid'
import { ProblemsPanel, type ServerCheck } from './problems'
import { AssignCard } from './assign-card'

export type DraftMeta = {
  id: string
  name: string
  year: number
  parentId: string | null
  parentName: string | null
  vigencia: string | null
  deleted: boolean
  updatedAt: string
}

type SaveState = { kind: 'saved'; at: Date } | { kind: 'dirty' } | { kind: 'saving' } | { kind: 'error'; message: string }

const AUTOSAVE_MS = 800

// Montar arrastando só no computador: no celular e tablet o Estúdio é só leitura.
const DESKTOP = '(min-width: 1024px)'
const subscribeDesktop = (cb: () => void) => {
  const mq = window.matchMedia(DESKTOP)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const useIsDesktop = () =>
  useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => true)

export type Focus = { classId?: string; segmentId?: string }

export function Estudio({ draft, data, initialLessons, focus: initialFocus }: { draft: DraftMeta; data: StudioData; initialLessons: Lesson[]; focus?: Focus }) {
  const router = useRouter()
  const isDesktop = useIsDesktop()
  const canEdit = useCanEdit() && !draft.deleted && isDesktop
  const idx = useMemo(() => buildIndex(data), [data])

  // ── Estado do rascunho + desfazer/refazer ──
  const [lessons, setLessons] = useState<Lesson[]>(initialLessons)
  const [past, setPast] = useState<Lesson[][]>([])
  const [future, setFuture] = useState<Lesson[][]>([])
  const [name, setName] = useState(draft.name)
  const [rev, setRev] = useState(0)
  const [save, setSave] = useState<SaveState>({ kind: 'saved', at: new Date(draft.updatedAt) })
  const [server, setServer] = useState<ServerCheck>(() => (initialLessons.length > 0 ? { state: 'checking' } : { state: 'idle' }))

  // ── Visão ──
  const [view, setView] = useState<'class' | 'teacher' | 'both'>('class')
  const [selected, setSelected] = useState<string | null>(null)
  // Foco (vindo de "Montar horário"): só as turmas do segmento no seletor, com anterior/próxima.
  const [focusSeg, setFocusSeg] = useState<string | null>(initialFocus?.segmentId && data.classes.some((c) => c.segmentId === initialFocus.segmentId) ? initialFocus.segmentId : null)
  const focusClasses = useMemo(() => (focusSeg ? data.classes.filter((c) => c.segmentId === focusSeg) : data.classes), [data.classes, focusSeg])
  const [classId, setClassId] = useState<string>(() => {
    if (initialFocus?.classId && data.classes.some((c) => c.id === initialFocus.classId)) return initialFocus.classId
    const pool = initialFocus?.segmentId ? data.classes.filter((c) => c.segmentId === initialFocus.segmentId) : data.classes
    return pool.find((c) => c.gridId)?.id ?? pool[0]?.id ?? data.classes[0]?.id ?? ''
  })
  // Disciplina "armada" por clique na paleta: o próximo clique numa célula a coloca.
  const [armed, setArmed] = useState<string | null>(null)
  const teachers = useMemo(() => {
    const m = new Map<string, string>()
    for (const a of data.assignments) m.set(a.teacherId, a.teacherName)
    for (const c of data.classes) if (c.homeroomTeacherId && c.homeroomTeacherName) m.set(c.homeroomTeacherId, c.homeroomTeacherName)
    return [...m.entries()].map(([id, n]) => ({ id, name: n })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }, [data])
  const [teacherId, setTeacherId] = useState<string>(() => teachers[0]?.id ?? '')
  const [onlyCurrent, setOnlyCurrent] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)
  // Card de professor e carga de uma disciplina (class_subjects.id), aberto da paleta ou dos problemas.
  const [editingSubject, setEditingSubject] = useState<string | null>(null)
  const [completing, setCompleting] = useState(false)

  // ── Arrasto ──
  const [active, setActive] = useState<DragItem | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const cls = idx.classById.get(classId) ?? null
  const teacherClasses = useMemo(
    () =>
      data.classes.filter(
        (c) => c.homeroomTeacherId === teacherId || data.assignments.some((a) => a.classId === c.id && a.teacherId === teacherId)
      ),
    [data, teacherId]
  )

  // ── Problemas ao vivo ──
  const problems = useMemo(() => findProblems(lessons, idx, data), [lessons, idx, data])
  const summary = useMemo(() => summarize(problems), [problems])
  const visibleProblems = useMemo(() => {
    if (!onlyCurrent) return problems
    return problems.filter((p) => (view !== 'teacher' ? p.classId === classId || p.cells.some((c) => c.classId === classId) : p.teacherId === teacherId))
  }, [problems, onlyCurrent, view, classId, teacherId])
  const flags = useMemo(() => {
    const m = new Map<string, Flag>()
    for (const p of problems) {
      if (p.severity === 'info') continue
      for (const c of p.cells) {
        const k = cellKey(c)
        if (p.severity === 'error' || !m.has(k)) m.set(k, p.severity === 'error' ? 'error' : 'warn')
      }
    }
    return m
  }, [problems])

  // O que está "na mão": arrastando, armado por clique ou a aula selecionada.
  const intent = useMemo((): DragItem | null => {
    if (active) return active
    if (armed) return { assignmentId: armed }
    if (selected) {
      const l = lessons.find((x) => x.id === selected)
      if (l) return { assignmentId: l.assignmentId, lessonId: l.id }
    }
    return null
  }, [active, armed, selected, lessons])

  // Veredito de cada célula visível para o que está na mão.
  const verdicts = useMemo(() => {
    if (!intent) return null
    const m = new Map<string, CellVerdict>()
    const a = idx.assignmentById.get(intent.assignmentId)
    if (!a) return m
    const target = idx.classById.get(a.classId)
    if (!target) return m
    for (const s of target.slots) {
      if (s.type !== 'LESSON') continue
      const cell = { classId: target.id, day: s.day, order: s.order }
      m.set(cellKey(cell), cellVerdict(lessons, idx, intent, cell))
    }
    return m
  }, [intent, lessons, idx])

  // ── Aplicar uma operação (com histórico) ──
  const apply = useCallback(
    (r: Result) => {
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      if (r.lessons === lessons) return
      setPast((p) => [...p.slice(-99), lessons])
      setFuture([])
      setLessons(r.lessons)
      setRev((n) => n + 1)
      setSave({ kind: 'dirty' })
    },
    [lessons]
  )
  const undo = useCallback(() => {
    const prev = past[past.length - 1]
    if (!prev) return
    setPast((p) => p.slice(0, -1))
    setFuture((f) => [lessons, ...f])
    setLessons(prev)
    setRev((n) => n + 1)
    setSave({ kind: 'dirty' })
  }, [past, lessons])
  const redo = useCallback(() => {
    const next = future[0]
    if (!next) return
    setFuture((f) => f.slice(1))
    setPast((p) => [...p, lessons])
    setLessons(next)
    setRev((n) => n + 1)
    setSave({ kind: 'dirty' })
  }, [future, lessons])

  // Selecionar uma aula: no lado a lado, o professor dela aparece embaixo.
  const select = useCallback(
    (id: string | null) => {
      setSelected(id)
      if (id) setArmed(null)
      if (!id) return
      const l = lessons.find((x) => x.id === id)
      const a = l ? idx.assignmentById.get(l.assignmentId) : null
      if (a && view === 'both') setTeacherId(a.teacherId)
    },
    [lessons, idx, view]
  )

  // Atalhos: Ctrl/Cmd+Z desfaz, Ctrl/Cmd+Shift+Z ou Ctrl+Y refaz. Com uma aula selecionada:
  // setas movem (←→ dia, ↑↓ aula), Delete devolve à paleta, F fixa, Esc solta a seleção.
  useEffect(() => {
    if (!canEdit) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      const k = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault()
          undo()
        } else if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault()
          redo()
        }
        return
      }
      if (e.key === 'Escape' && armed) {
        setArmed(null)
        return
      }
      if (!selected) return
      const l = lessons.find((x) => x.id === selected)
      const a = l ? idx.assignmentById.get(l.assignmentId) : null
      const c = a ? idx.classById.get(a.classId) : null
      const slot = l ? idx.slotById.get(l.slotId) : null
      if (!l || !a || !c || !slot) return
      if (e.key === 'Escape') {
        setSelected(null)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        apply(removeLesson(lessons, idx, l.id))
        setSelected(null)
        return
      }
      if (k === 'f') {
        e.preventDefault()
        apply(toggleLock(lessons, idx, l.id))
        return
      }
      const days = [...new Set(c.slots.map((s) => s.day))].sort((x, y) => x - y)
      const orders = [...new Set(c.slots.filter((s) => s.type === 'LESSON').map((s) => s.order))].sort((x, y) => x - y)
      let day = l.day
      let order = slot.order
      if (e.key === 'ArrowLeft') day = days[Math.max(0, days.indexOf(l.day) - 1)] ?? day
      else if (e.key === 'ArrowRight') day = days[Math.min(days.length - 1, days.indexOf(l.day) + 1)] ?? day
      else if (e.key === 'ArrowUp') order = orders[Math.max(0, orders.indexOf(slot.order) - 1)] ?? order
      else if (e.key === 'ArrowDown') order = orders[Math.min(orders.length - 1, orders.indexOf(slot.order) + 1)] ?? order
      else return
      e.preventDefault()
      if (day !== l.day || order !== slot.order) apply(moveLesson(lessons, idx, l.id, { day, order }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canEdit, undo, redo, selected, armed, lessons, idx, apply])

  // ── Autosave ──
  // O que está na tela, lido fora da renderização (a gravação é assíncrona).
  const latest = useRef({ lessons, name, rev })
  useEffect(() => {
    latest.current = { lessons, name, rev }
  })
  const savedRev = useRef(0)
  const inFlight = useRef(false)
  // Mudou enquanto salvava: incrementa para o efeito de autosave rodar de novo.
  const [saveTick, setSaveTick] = useState(0)

  const persist = useCallback(async () => {
    if (inFlight.current) return
    const { lessons: ls, name: nm, rev: r } = latest.current
    if (r === savedRev.current) return
    inFlight.current = true
    setSave({ kind: 'saving' })
    setServer({ state: 'checking' })
    try {
      const res = await fetch(`/api/estudio/${draft.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nm.trim() || undefined, lessons: toPlaced(ls) }),
      })
      const body = (await res.json()) as { savedAt?: string; validation?: SolutionValidationResult | null; validationError?: string; error?: string }
      if (!res.ok) throw new Error(body.error ?? `Erro ${res.status}`)
      savedRev.current = r
      inFlight.current = false
      if (latest.current.rev !== r) {
        setSaveTick((n) => n + 1)
        return
      }
      setSave({ kind: 'saved', at: new Date(body.savedAt ?? Date.now()) })
      setServer({ state: 'done', result: body.validation ?? null, error: body.validationError })
    } catch (e) {
      inFlight.current = false
      setSave({ kind: 'error', message: e instanceof Error ? e.message : 'Erro de conexão.' })
      setServer({ state: 'idle' })
    }
  }, [draft.id])

  useEffect(() => {
    if (!canEdit || rev === 0) return
    const t = setTimeout(() => void persist(), AUTOSAVE_MS)
    return () => clearTimeout(t)
  }, [rev, saveTick, canEdit, persist])

  // Conferência inicial do motor (rascunho aberto com aulas) — o estado já nasce "checking".
  useEffect(() => {
    if (initialLessons.length === 0) return
    let cancelled = false
    fetch(`/api/estudio/${draft.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessons: toPlaced(initialLessons) }),
    })
      .then((r) => r.json())
      .then((body: { validation?: SolutionValidationResult | null; validationError?: string }) => {
        if (!cancelled) setServer({ state: 'done', result: body.validation ?? null, error: body.validationError })
      })
      .catch(() => {
        if (!cancelled) setServer({ state: 'idle' })
      })
    return () => {
      cancelled = true
    }
    // só na abertura
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dirty = save.kind !== 'saved'
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // ── Arrastar e soltar ──
  function onDragStart(e: DragStartEvent) {
    const d = e.active.data.current as { kind: 'palette' | 'lesson'; assignmentId: string; lessonId?: string } | undefined
    if (!d) return
    setArmed(null)
    setActive({ assignmentId: d.assignmentId, lessonId: d.lessonId })
  }
  function onDragEnd(e: DragEndEvent) {
    const d = e.active.data.current as { kind: 'palette' | 'lesson'; assignmentId: string; lessonId?: string } | undefined
    const over = e.over?.data.current as { kind: 'cell' | 'tcell' | 'palette'; classId?: string; day?: number; order?: number } | undefined
    setActive(null)
    if (!d || !over) return
    if (over.kind === 'palette') {
      if (d.kind === 'lesson' && d.lessonId) apply(removeLesson(lessons, idx, d.lessonId))
      return
    }
    const a = idx.assignmentById.get(d.assignmentId)
    if (!a) return
    const cell: CellRef = { classId: over.kind === 'cell' ? over.classId! : a.classId, day: over.day!, order: over.order! }
    if (d.kind === 'palette') apply(placeLesson(lessons, idx, d.assignmentId, cell))
    else if (d.lessonId) apply(moveLesson(lessons, idx, d.lessonId, { day: cell.day, order: cell.order }))
  }

  // ── Completar automaticamente ──
  const lockedCount = lessons.filter((l) => l.locked).length
  async function complete() {
    if (completing || inFlight.current) return
    const msg =
      lockedCount > 0
        ? `O motor mantém as ${lockedCount} aula(s) fixada(s), tenta manter as demais onde estão e coloca o que falta. Pode demorar até um minuto. Continuar?`
        : 'Nenhuma aula está fixada: o motor tenta manter as aulas onde estão e coloca o que falta, mas pode mover qualquer uma. Fixe (alfinete) as que não podem sair do lugar. Continuar?'
    if (!confirm(msg)) return
    // Garante que o servidor tem o estado atual (as fixadas vêm do banco).
    if (latest.current.rev !== savedRev.current) {
      await persist()
      if (latest.current.rev !== savedRev.current) {
        toast.error('Não deu para salvar o rascunho antes de completar. Tente de novo.')
        return
      }
    }
    setCompleting(true)
    setServer({ state: 'checking' })
    try {
      const res = await fetch(`/api/estudio/${draft.id}/complete`, { method: 'POST' })
      const body = (await res.json()) as {
        lessons?: Lesson[]
        status?: string
        warnings?: string[]
        unpinned?: number
        validation?: SolutionValidationResult | null
        error?: string
        savedAt?: string
      }
      if (!res.ok || !body.lessons) {
        toast.error(body.error ?? 'Não foi possível completar o horário.')
        setServer({ state: 'idle' })
        return
      }
      setPast((p) => [...p.slice(-99), lessons])
      setFuture([])
      setLessons(body.lessons)
      // O servidor já gravou este estado: a próxima revisão conta como salva.
      const r = latest.current.rev + 1
      savedRev.current = r
      setRev(r)
      setSave({ kind: 'saved', at: new Date(body.savedAt ?? Date.now()) })
      setServer({ state: 'done', result: body.validation ?? null })
      if (body.status === 'PARTIAL') toast.warning(body.warnings?.[0] ?? 'O motor não conseguiu colocar todas as aulas.')
      else toast.success('Horário completado. Confira os problemas e ajuste o que quiser.')
      if (body.unpinned) toast.warning(`${body.unpinned} aula(s) fixada(s) não puderam ficar onde estavam.`)
    } catch {
      toast.error('Erro de conexão.')
      setServer({ state: 'idle' })
    } finally {
      setCompleting(false)
    }
  }

  // ── Ir para a célula de um problema ──
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function goTo(cells: CellRef[], pClassId?: string, pTeacherId?: string) {
    const cell = cells[0]
    const targetClass = cell?.classId ?? pClassId
    if (view === 'teacher' && pTeacherId && !targetClass) setTeacherId(pTeacherId)
    else if (targetClass) {
      if (view === 'teacher') setView('class')
      setClassId(targetClass)
      if (pTeacherId && view === 'both') setTeacherId(pTeacherId)
    }
    if (!cell) return
    const k = cellKey(cell)
    setFocus(k)
    if (focusTimer.current) clearTimeout(focusTimer.current)
    focusTimer.current = setTimeout(() => setFocus(null), 2200)
    requestAnimationFrame(() => {
      document.querySelector(`[data-cell="${CSS.escape(k)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
    })
  }

  // ── Paleta ──
  const paletteItems = useMemo((): PaletteItem[] => {
    const byClass = view !== 'teacher'
    const list = byClass ? data.assignments.filter((a) => a.classId === classId) : data.assignments.filter((a) => a.teacherId === teacherId)
    return list
      .map((a) => ({
        a,
        placed: placedCount(lessons, a.id),
        subtitle: byClass ? a.teacherName : (idx.classById.get(a.classId)?.name ?? ''),
      }))
      .sort((x, y) => (byClass ? x.a.subjectName.localeCompare(y.a.subjectName, 'pt-BR') : x.subtitle.localeCompare(y.subtitle, 'pt-BR') || x.a.subjectName.localeCompare(y.a.subjectName, 'pt-BR')))
  }, [data.assignments, view, classId, teacherId, lessons, idx])
  const paletteUnassigned = useMemo(() => (view !== 'teacher' ? data.unassigned.filter((u) => u.classId === classId) : []), [data.unassigned, view, classId])

  const activeAssignment = active ? idx.assignmentById.get(active.assignmentId) : null
  const activeLesson = active?.lessonId ? lessons.find((l) => l.id === active.lessonId) : null

  const engineHard = server.state === 'done' ? (server.result?.hardViolations.length ?? 0) : 0
  const canPublish = canEdit && lessons.length > 0 && summary.errors === 0 && summary.missing === 0 && engineHard === 0 && save.kind === 'saved' && server.state === 'done'
  const publishHint = !canEdit
    ? undefined
    : lessons.length === 0
      ? 'Coloque as aulas antes de publicar.'
      : summary.errors > 0 || engineHard > 0
        ? 'Resolva os erros antes de publicar.'
        : summary.missing > 0
          ? 'Ainda faltam aulas por colocar.'
          : save.kind !== 'saved'
            ? 'Aguarde o rascunho salvar.'
            : server.state !== 'done'
              ? 'Aguarde a conferência do motor.'
              : undefined

  // Montar por clique: disciplina armada + célula = colocar; aula selecionada + célula = mover/trocar.
  function onCellClick(day: number, order: number, cellClassId: string | null) {
    if (armed) {
      const a = idx.assignmentById.get(armed)
      if (!a) return
      const cell: CellRef = { classId: cellClassId ?? a.classId, day, order }
      const r = placeLesson(lessons, idx, armed, cell)
      apply(r)
      // Continua armada enquanto faltar aula dessa disciplina; senão solta.
      if (r.ok && placedCount(r.lessons, armed) >= a.weekly) setArmed(null)
      return
    }
    if (selected) {
      const l = lessons.find((x) => x.id === selected)
      if (!l) return
      apply(moveLesson(lessons, idx, l.id, { day, order }))
      setSelected(null)
    }
  }
  function onLessonClick(lessonId: string, cell: CellRef) {
    if (armed) {
      onCellClick(cell.day, cell.order, cell.classId)
      return
    }
    if (selected && selected !== lessonId) {
      const l = lessons.find((x) => x.id === selected)
      const a = l ? idx.assignmentById.get(l.assignmentId) : null
      if (l && a && a.classId === cell.classId) {
        apply(moveLesson(lessons, idx, l.id, { day: cell.day, order: cell.order }))
        setSelected(null)
        return
      }
    }
    select(selected === lessonId ? null : lessonId)
  }

  const handlers = {
    canEdit,
    verdicts,
    flags,
    focus,
    onLock: (id: string) => apply(toggleLock(lessons, idx, id)),
    onRemove: (id: string) => apply(removeLesson(lessons, idx, id)),
    selected,
    onSelect: select,
    onCellClick,
    onLessonClick,
  }
  const armedAssignment = armed ? idx.assignmentById.get(armed) : null
  const selectedAssignment = selected ? idx.assignmentById.get(lessons.find((l) => l.id === selected)?.assignmentId ?? '') : null

  // Turma anterior / próxima dentro do foco (ou de todas).
  const orderedClasses = useMemo(() => {
    const pool = focusClasses.length ? focusClasses : data.classes
    return [...pool].sort((a, b) => a.unitName.localeCompare(b.unitName, 'pt-BR') || (a.segmentName ?? '').localeCompare(b.segmentName ?? '', 'pt-BR') || a.name.localeCompare(b.name, 'pt-BR'))
  }, [focusClasses, data.classes])
  const classPos = orderedClasses.findIndex((c) => c.id === classId)
  function goClass(delta: number) {
    const next = orderedClasses[classPos + delta]
    if (next) {
      setClassId(next.id)
      setSelected(null)
      setArmed(null)
    }
  }
  const classProgress = (id: string) => {
    const total = data.assignments.filter((a) => a.classId === id).reduce((n, a) => n + a.weekly, 0)
    const placed = lessons.filter((l) => idx.assignmentById.get(l.assignmentId)?.classId === id).length
    return total ? `${placed}/${total}` : '—'
  }

  // Turmas agrupadas por unidade/segmento para o seletor.
  const classGroups = useMemo(() => {
    const m = new Map<string, StudioClass[]>()
    for (const c of focusClasses) {
      const k = `${c.unitName}${c.segmentName ? ` · ${c.segmentName}` : ''}`
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return [...m.entries()]
  }, [focusClasses])

  const currentLessons = useMemo(() => {
    if (view !== 'teacher') {
      const total = data.assignments.filter((a) => a.classId === classId).reduce((n, a) => n + a.weekly, 0)
      const placed = lessons.filter((l) => idx.assignmentById.get(l.assignmentId)?.classId === classId).length
      return { placed, total }
    }
    const total = data.assignments.filter((a) => a.teacherId === teacherId).reduce((n, a) => n + a.weekly, 0)
    const placed = lessons.filter((l) => idx.assignmentById.get(l.assignmentId)?.teacherId === teacherId).length
    return { placed, total }
  }, [view, classId, teacherId, data.assignments, lessons, idx])

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="space-y-4">
        {/* Cabeçalho */}
        <div className="sticky top-0 z-30 -mx-4 border-b border-areia-escura bg-areia/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/dashboard/estudio" className="btn-ghost min-h-9 px-2 py-1" aria-label="Voltar ao Estúdio">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {canEdit ? (
                  <input
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      setRev((n) => n + 1)
                      setSave({ kind: 'dirty' })
                    }}
                    aria-label="Nome do rascunho"
                    className="min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-1 py-0.5 text-lg font-bold text-marinho hover:border-areia-escura focus:border-marinho focus:bg-white focus:outline-none"
                  />
                ) : (
                  <h1 className="truncate text-lg font-bold text-marinho">{name}</h1>
                )}
                <span className="chip shrink-0 bg-dourado-claro text-dourado-escuro">{draft.deleted ? 'apagado' : 'rascunho'}</span>
              </div>
              <p className="truncate px-1 text-xs text-cinza">
                {draft.year}
                {draft.vigencia ? ` · vigência ${draft.vigencia}` : ''}
                {draft.parentName ? ` · a partir de ${draft.parentName}` : ' · montado do zero'}
                {' · '}
                <SaveStatus state={save} onRetry={() => void persist()} />
              </p>
            </div>
            {canEdit && (
              <div className="flex items-center gap-1">
                <button type="button" className="btn-ghost min-h-9 px-2 py-1" onClick={undo} disabled={past.length === 0} title="Desfazer (Ctrl+Z)">
                  <Undo2 className="h-4 w-4" />
                </button>
                <button type="button" className="btn-ghost min-h-9 px-2 py-1" onClick={redo} disabled={future.length === 0} title="Refazer (Ctrl+Shift+Z)">
                  <Redo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="btn-outline min-h-9 py-1.5"
                  onClick={complete}
                  disabled={completing || summary.missing === 0}
                  title={summary.missing === 0 ? 'Todas as aulas já estão colocadas.' : 'O motor coloca o que falta, respeitando as aulas fixadas'}
                >
                  {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  <span className="hidden sm:inline">{completing ? 'Completando…' : 'Completar automaticamente'}</span>
                </button>
                <button
                  type="button"
                  className="btn-gold min-h-9 py-1.5"
                  onClick={() => setPublishOpen(true)}
                  disabled={!canPublish}
                  title={publishHint}
                >
                  <Send className="h-4 w-4" /> Publicar
                </button>
              </div>
            )}
          </div>

          {/* Visão e seletor */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-areia-escura bg-white text-xs">
              <button type="button" onClick={() => setView('class')} className={cn('flex items-center gap-1.5 px-3 py-1.5 font-medium', view === 'class' ? 'bg-marinho text-white' : 'text-cinza hover:text-marinho')}>
                <School className="h-3.5 w-3.5" /> Por turma
              </button>
              <button type="button" onClick={() => setView('teacher')} className={cn('flex items-center gap-1.5 border-l border-areia-escura px-3 py-1.5 font-medium', view === 'teacher' ? 'bg-marinho text-white' : 'text-cinza hover:text-marinho')}>
                <Users className="h-3.5 w-3.5" /> Por professor
              </button>
              <button type="button" onClick={() => setView('both')} className={cn('hidden items-center gap-1.5 border-l border-areia-escura px-3 py-1.5 font-medium lg:flex', view === 'both' ? 'bg-marinho text-white' : 'text-cinza hover:text-marinho')} title="Turma em cima, professor embaixo: clique numa aula para ver o professor dela">
                <Columns2 className="h-3.5 w-3.5" /> Lado a lado
              </button>
            </div>
            {view !== 'teacher' && (
              <span className="flex items-center gap-1">
                <button type="button" className="btn-ghost min-h-9 px-1.5" onClick={() => goClass(-1)} disabled={classPos <= 0} title="Turma anterior" aria-label="Turma anterior">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select value={classId} onChange={(e) => { setClassId(e.target.value); setSelected(null); setArmed(null) }} className="input min-h-9 w-auto max-w-[280px] py-1 text-sm" aria-label="Turma">
                  {classGroups.map(([label, list]) => (
                    <optgroup key={label} label={label}>
                      {list.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {classProgress(c.id)}
                          {c.gridId ? '' : ' (sem grade)'}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button type="button" className="btn-ghost min-h-9 px-1.5" onClick={() => goClass(1)} disabled={classPos < 0 || classPos >= orderedClasses.length - 1} title="Próxima turma" aria-label="Próxima turma">
                  <ChevronRight className="h-4 w-4" />
                </button>
                {focusSeg && (
                  <span className="chip gap-1 bg-marinho/10 text-marinho">
                    foco: {data.classes.find((c) => c.segmentId === focusSeg)?.segmentName}
                    <button type="button" onClick={() => setFocusSeg(null)} aria-label="Ver todas as turmas" title="Ver todas as turmas" className="rounded-full hover:bg-marinho/15">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </span>
            )}
            {view !== 'class' && (
              <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="input min-h-9 w-auto max-w-[260px] py-1 text-sm" aria-label="Professor">
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            )}
            <span className="text-xs text-cinza">
              <b className="text-marinho">{currentLessons.placed}</b> de {currentLessons.total} aulas colocadas
            </span>
            {canEdit && (
              <span className={cn('ml-auto hidden items-center gap-1.5 text-[11px] md:flex', armedAssignment || selectedAssignment ? 'rounded-md bg-marinho px-2 py-1 font-medium text-white' : 'text-cinza')}>
                {armedAssignment ? (
                  <>
                    <MousePointerClick className="h-3.5 w-3.5" /> Agora clique numa célula verde para colocar {armedAssignment.subjectName} (Esc cancela)
                  </>
                ) : selectedAssignment ? (
                  <>
                    <MousePointerClick className="h-3.5 w-3.5" /> {selectedAssignment.subjectName} selecionada: clique noutra célula para mover ou trocar · setas · Delete · F fixa · Esc
                  </>
                ) : (
                  'Clique numa disciplina e depois na célula, ou arraste · solte sobre uma aula para trocar'
                )}
              </span>
            )}
          </div>
        </div>

        {!canEdit && (
          <p className="rounded-lg border border-dourado/40 bg-dourado/10 px-3 py-2 text-sm text-dourado-escuro">
            {draft.deleted ? 'Este rascunho foi apagado e está disponível só para consulta.' : 'Seu perfil é de consulta: dá para ver o rascunho, não para mexer.'}
          </p>
        )}

        {!isDesktop && !draft.deleted && (
          <p className="rounded-lg border border-areia-escura bg-white px-3 py-2 text-xs text-cinza">Aqui o rascunho é só para consulta. Para montar arrastando as aulas, abra no computador.</p>
        )}

        {/* Três colunas: paleta · grade · problemas */}
        <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)_300px] lg:items-start">
          <Palette
            title={view !== 'teacher' ? `Paleta · ${cls?.name ?? 'Turma'}` : `Paleta · ${teachers.find((t) => t.id === teacherId)?.name ?? 'Professor'}`}
            items={paletteItems}
            unassigned={paletteUnassigned}
            canEdit={canEdit}
            dragging={!!active?.lessonId}
            armed={armed}
            onArm={(id) => {
              setArmed(id)
              if (id) setSelected(null)
            }}
            onEdit={canEdit ? (id) => setEditingSubject(id) : undefined}
          />

          <div className="min-w-0">
            {view !== 'teacher' &&
              (cls ? <ClassGrid cls={cls} lessons={lessons} idx={idx} h={handlers} /> : <p className="text-sm text-cinza">Nenhuma turma ativa em {draft.year}.</p>)}
            {view === 'both' && (
              <p className="mt-4 mb-1.5 text-xs font-semibold text-marinho">
                <Users className="mr-1 inline h-3.5 w-3.5" /> {teachers.find((t) => t.id === teacherId)?.name ?? 'Professor'} na semana
              </p>
            )}
            {view !== 'class' && (
              <TeacherGrid teacherId={teacherId} classes={teacherClasses} lessons={lessons} idx={idx} h={handlers} draggingClassId={activeAssignment?.classId ?? null} />
            )}
            {intent && (
              <p className="mt-2 text-[11px] text-cinza">
                <span className="mr-2 inline-block size-2.5 rounded-sm bg-verde/40 ring-1 ring-verde" /> livre
                <span className="mr-2 ml-3 inline-block size-2.5 rounded-sm ring-1 ring-marinho" /> troca
                <span className="mr-2 ml-3 inline-block size-2.5 rounded-sm bg-vermelho/30 ring-1 ring-vermelho" /> choque ou restrição
                <span className="mr-2 ml-3 inline-block size-2.5 rounded-sm bg-amarelo/30 ring-1 ring-amarelo" /> preferência
              </p>
            )}
          </div>

          <ProblemsPanel
            problems={visibleProblems}
            summary={summary}
            onlyCurrent={onlyCurrent}
            setOnlyCurrent={setOnlyCurrent}
            currentLabel={view !== 'teacher' ? (cls ? `a turma ${cls.name}` : null) : `${teachers.find((t) => t.id === teacherId)?.name ?? 'este professor'}`}
            server={server}
            onGo={goTo}
            onAssign={canEdit ? (id) => setEditingSubject(id) : undefined}
          />
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {activeAssignment && (
          <div className="w-[120px]">
            <LessonBlock
              ghost
              title={activeAssignment.subjectName}
              subtitle={view !== 'teacher' ? activeAssignment.teacherName : idx.classById.get(activeAssignment.classId)?.name}
              color={activeAssignment.subjectColor}
              locked={activeLesson?.locked}
            />
          </div>
        )}
      </DragOverlay>

      {editingSubject && <AssignCard classSubjectId={editingSubject} data={data} onClose={() => setEditingSubject(null)} />}

      <PublishModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        draft={draft}
        name={name}
        onPublished={(id) => {
          setSave({ kind: 'saved', at: new Date() })
          router.push(`/dashboard/schedules/${id}`)
          router.refresh()
        }}
      />
    </DndContext>
  )
}

function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state.kind === 'saved') {
    return (
      <span className="inline-flex items-center gap-1 text-verde">
        <Check className="h-3 w-3" /> salvo às {state.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
      </span>
    )
  }
  if (state.kind === 'saving') {
    return (
      <span className="inline-flex items-center gap-1">
        <Loader2 className="h-3 w-3 animate-spin" /> salvando…
      </span>
    )
  }
  if (state.kind === 'dirty') return <span>alterações pendentes…</span>
  return (
    <span className="inline-flex items-center gap-1 text-vermelho">
      <CloudOff className="h-3 w-3" /> não salvou ({state.message}){' '}
      <button type="button" onClick={onRetry} className="underline">tentar de novo</button>
    </span>
  )
}

function PublishModal({ open, onClose, draft, name, onPublished }: { open: boolean; onClose: () => void; draft: DraftMeta; name: string; onPublished: (id: string) => void }) {
  const [mode, setMode] = useState<'replace' | 'keep'>(draft.parentName ? 'replace' : 'keep')
  const [finalName, setFinalName] = useState(name)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function publish() {
    setBusy(true)
    setErrors([])
    try {
      const res = await fetch(`/api/estudio/${draft.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: draft.parentName ? mode : 'keep', name: finalName.trim() || undefined }),
      })
      const body = (await res.json()) as { scheduleId?: string; error?: string; validation?: SolutionValidationResult }
      if (!res.ok) {
        setErrors(body.validation ? body.validation.hardViolations.map((v) => v.description) : [body.error ?? 'Erro ao publicar.'])
        return
      }
      toast.success('Horário publicado.')
      onPublished(body.scheduleId!)
    } catch {
      setErrors(['Erro de conexão.'])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} title="Publicar horário" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-cinza">O rascunho vira um horário concluído, igual aos gerados pelo motor: aparece em Horários gerados e pode ser marcado como base do ano.</p>
        <div>
          <label className="label" htmlFor="pub-name">Nome do horário</label>
          <input id="pub-name" className="input" value={finalName} onChange={(e) => setFinalName(e.target.value)} />
        </div>
        {draft.parentName && (
          <fieldset className="space-y-2">
            <legend className="label">Este rascunho partiu de “{draft.parentName}”</legend>
            <label className={cn('flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm', mode === 'replace' ? 'border-marinho bg-marinho/5' : 'border-areia-escura')}>
              <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="mt-0.5" />
              <span>
                <b className="text-marinho">Substituir o original</b>
                <span className="block text-xs text-cinza">O original vai para o histórico de apagados; se era o horário base, este passa a ser.</span>
              </span>
            </label>
            <label className={cn('flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm', mode === 'keep' ? 'border-marinho bg-marinho/5' : 'border-areia-escura')}>
              <input type="radio" name="mode" checked={mode === 'keep'} onChange={() => setMode('keep')} className="mt-0.5" />
              <span>
                <b className="text-marinho">Manter os dois</b>
                <span className="block text-xs text-cinza">O original continua como está e este entra como mais um horário.</span>
              </span>
            </label>
          </fieldset>
        )}
        {errors.length > 0 && (
          <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-vermelho/30 bg-vermelho/5 p-3 text-xs text-vermelho">
            {errors.map((e, i) => (
              <li key={i}>• {e}</li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn-gold" onClick={publish} disabled={busy}>
            <Send className="h-4 w-4" /> {busy ? 'Publicando…' : 'Publicar'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
