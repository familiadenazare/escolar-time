// Lógica pura do Estúdio de horários (sem React, sem banco) — testada em model.test.ts.
//
// O rascunho é uma lista de aulas colocadas (Lesson). Tudo que o usuário faz arrastando
// (colocar, mover, trocar, devolver à paleta, fixar) vira uma função daqui que devolve a
// nova lista ou um erro em português. O choque de professor usa o MESMO critério do motor
// (src/engine/time.ts): sobreposição de horário real, porque cada turma tem a própria grade.

import type { EngineConstraint } from '@/engine/types'
import { findTeacherClashes, overlaps, toMinutes, type Interval, type TimedItem } from '@/engine/time'

// ─── Dados do Estúdio (vêm do servidor, ver src/lib/estudio-data.ts) ─────────

export type StudioSlot = {
  id: string
  classId: string
  day: number
  order: number
  start: string
  end: string
  type: 'LESSON' | 'BREAK' | 'ROUTINE'
  label: string | null
}

export type StudioClass = {
  id: string
  name: string
  unitId: string
  unitName: string
  segmentId: string | null
  segmentName: string | null
  segmentColor: string | null
  shift: string | null
  homeroomTeacherId: string | null
  homeroomTeacherName: string | null
  /** Nulo quando a turma não tem grade na vigência do rascunho. */
  gridId: string | null
  slots: StudioSlot[]
}

export type StudioAssignment = {
  id: string
  /** class_subjects.id: para editar carga e professor sem sair do Estúdio. */
  classSubjectId: string
  classId: string
  subjectId: string
  subjectName: string
  subjectColor: string | null
  teacherId: string
  teacherName: string
  weekly: number
  allowDouble: boolean
  groupKey: string | null
}

/** Disciplina da turma ainda sem professor: aparece na paleta, mas não pode ser colocada. */
export type StudioUnassigned = { classSubjectId: string; classId: string; subjectId: string; subjectName: string; subjectColor: string | null; weekly: number }

export type StudioConstraint = EngineConstraint & { teacherId: string }

/** Professor ativo, com a carga no ano e as disciplinas vinculadas (para atribuir no Estúdio). */
export type StudioTeacher = { id: string; name: string; load: number; maxWeekly: number | null; subjectIds: string[] }

export type StudioData = {
  classes: StudioClass[]
  assignments: StudioAssignment[]
  unassigned: StudioUnassigned[]
  constraints: StudioConstraint[]
  teachers: StudioTeacher[]
}

/** Uma aula colocada no rascunho. `id` é só do navegador (o banco regrava tudo a cada salvamento). */
export type Lesson = { id: string; assignmentId: string; day: number; slotId: string; locked: boolean }

export type CellRef = { classId: string; day: number; order: number }

export type Result = { ok: true; lessons: Lesson[] } | { ok: false; error: string }

export const DAY_NAME: Record<number, string> = {
  0: 'domingo',
  1: 'segunda',
  2: 'terça',
  3: 'quarta',
  4: 'quinta',
  5: 'sexta',
  6: 'sábado',
}

export const DAY_SHORT: Record<number, string> = { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' }

export const cellKey = (c: CellRef) => `${c.classId}:${c.day}:${c.order}`
export const posKey = (day: number, order: number) => `${day}:${order}`
export const slotInterval = (s: Pick<StudioSlot, 'start' | 'end'>): Interval => ({ start: toMinutes(s.start), end: toMinutes(s.end) })
export const slotTime = (s: Pick<StudioSlot, 'start' | 'end'>) => `${s.start.slice(0, 5)}–${s.end.slice(0, 5)}`
export const where = (day: number, order: number) => `${order}ª aula de ${DAY_NAME[day] ?? `dia ${day}`}`

let seq = 0
/** Id de aula novo (só precisa ser único dentro do rascunho aberto). */
export function newLessonId(): string {
  seq += 1
  return `l${Date.now().toString(36)}${seq.toString(36)}`
}

// ─── Índices ─────────────────────────────────────────────────────────────────

export type Index = {
  classById: Map<string, StudioClass>
  assignmentById: Map<string, StudioAssignment>
  slotById: Map<string, StudioSlot>
  /** cellKey → slot da grade daquela turma. */
  slotAt: Map<string, StudioSlot>
  /** groupKey → atribuições do grupo (aulas agrupadas de várias turmas). */
  groups: Map<string, StudioAssignment[]>
  /** "teacherId|day" → rotinas que a regente conduz (ocupam o horário dela). */
  routines: Map<string, { slot: StudioSlot; className: string }[]>
  constraintsByTeacher: Map<string, StudioConstraint[]>
}

export function buildIndex(data: StudioData): Index {
  const classById = new Map(data.classes.map((c) => [c.id, c]))
  const assignmentById = new Map(data.assignments.map((a) => [a.id, a]))
  const slotById = new Map<string, StudioSlot>()
  const slotAt = new Map<string, StudioSlot>()
  const routines = new Map<string, { slot: StudioSlot; className: string }[]>()
  for (const c of data.classes) {
    for (const s of c.slots) {
      slotById.set(s.id, s)
      slotAt.set(cellKey({ classId: c.id, day: s.day, order: s.order }), s)
      if (s.type === 'ROUTINE' && c.homeroomTeacherId) {
        const k = `${c.homeroomTeacherId}|${s.day}`
        const arr = routines.get(k) ?? []
        arr.push({ slot: s, className: c.name })
        routines.set(k, arr)
      }
    }
  }
  const groups = new Map<string, StudioAssignment[]>()
  for (const a of data.assignments) {
    if (!a.groupKey) continue
    const arr = groups.get(a.groupKey) ?? []
    arr.push(a)
    groups.set(a.groupKey, arr)
  }
  const constraintsByTeacher = new Map<string, StudioConstraint[]>()
  for (const c of data.constraints) {
    const arr = constraintsByTeacher.get(c.teacherId) ?? []
    arr.push(c)
    constraintsByTeacher.set(c.teacherId, arr)
  }
  return { classById, assignmentById, slotById, slotAt, groups, routines, constraintsByTeacher }
}

export function cellOf(l: Lesson, idx: Index): CellRef | null {
  const slot = idx.slotById.get(l.slotId)
  const a = idx.assignmentById.get(l.assignmentId)
  if (!slot || !a) return null
  return { classId: a.classId, day: l.day, order: slot.order }
}

export function lessonsAt(lessons: Lesson[], idx: Index, cell: CellRef): Lesson[] {
  const k = cellKey(cell)
  return lessons.filter((l) => {
    const c = cellOf(l, idx)
    return c && cellKey(c) === k
  })
}

export function placedCount(lessons: Lesson[], assignmentId: string): number {
  let n = 0
  for (const l of lessons) if (l.assignmentId === assignmentId) n++
  return n
}

/** Dono de uma aula para o critério de choque: aula agrupada no mesmo dia/aula é uma só. */
export function ownerOf(l: Lesson, idx: Index): string {
  const a = idx.assignmentById.get(l.assignmentId)
  const slot = idx.slotById.get(l.slotId)
  if (a?.groupKey && slot) return `g:${a.groupKey}:${posKey(l.day, slot.order)}`
  return `l:${l.id}`
}

// ─── Unidades que se movem juntas ────────────────────────────────────────────

/**
 * A aula e, se for agrupada, as aulas das outras turmas do grupo no mesmo dia/aula.
 * Devolve os ids das aulas.
 */
function unitOf(lessons: Lesson[], idx: Index, lessonId: string): Set<string> {
  const ids = new Set<string>([lessonId])
  const l = lessons.find((x) => x.id === lessonId)
  if (!l) return ids
  const a = idx.assignmentById.get(l.assignmentId)
  const slot = idx.slotById.get(l.slotId)
  if (!a?.groupKey || !slot) return ids
  for (const other of lessons) {
    if (other.id === l.id || other.day !== l.day) continue
    const oa = idx.assignmentById.get(other.assignmentId)
    const os = idx.slotById.get(other.slotId)
    if (oa?.groupKey === a.groupKey && os?.order === slot.order) ids.add(other.id)
  }
  return ids
}

/** Slot de aula da turma em (dia, ordem) ou uma mensagem explicando por que não dá. */
function lessonSlot(idx: Index, cell: CellRef): { slot: StudioSlot } | { error: string } {
  const cls = idx.classById.get(cell.classId)
  const name = cls?.name ?? 'Turma'
  if (!cls?.gridId) return { error: `${name} não tem grade horária nesta vigência.` }
  const slot = idx.slotAt.get(cellKey(cell))
  if (!slot) return { error: `${name} não tem ${where(cell.day, cell.order)}.` }
  if (slot.type === 'BREAK') return { error: `A ${where(cell.day, cell.order)} é intervalo para ${name}.` }
  if (slot.type === 'ROUTINE') return { error: `A ${where(cell.day, cell.order)} é "${slot.label || 'rotina'}" para ${name}, não é aula.` }
  return { slot }
}

// ─── Operações ───────────────────────────────────────────────────────────────

/**
 * Coloca uma aula da paleta na célula. Se a célula já tiver aula, a que estava lá volta
 * para a paleta. Atribuição agrupada entra junto nas outras turmas do grupo (mesmo dia/aula),
 * também devolvendo à paleta o que estiver lá.
 */
export function placeLesson(lessons: Lesson[], idx: Index, assignmentId: string, cell: CellRef): Result {
  const a = idx.assignmentById.get(assignmentId)
  if (!a) return { ok: false, error: 'Atribuição não encontrada.' }
  if (a.classId !== cell.classId) return { ok: false, error: `${a.subjectName} é de outra turma.` }
  const members = a.groupKey ? (idx.groups.get(a.groupKey) ?? [a]) : [a]
  const added: Lesson[] = []
  const removed = new Set<string>()
  for (const m of members) {
    const target = { classId: m.classId, day: cell.day, order: cell.order }
    const r = lessonSlot(idx, target)
    if ('error' in r) return { ok: false, error: m === a ? r.error : `${r.error} (aula agrupada)` }
    for (const occ of lessonsAt(lessons, idx, target)) for (const id of unitOf(lessons, idx, occ.id)) removed.add(id)
    added.push({ id: newLessonId(), assignmentId: m.id, day: cell.day, slotId: r.slot.id, locked: false })
  }
  return { ok: true, lessons: [...lessons.filter((l) => !removed.has(l.id)), ...added] }
}

/**
 * Move uma aula para outro dia/aula da mesma turma. Célula ocupada = as duas trocam de
 * lugar. Aulas agrupadas levam junto as outras turmas do grupo (e trocam com o que houver lá).
 */
export function moveLesson(lessons: Lesson[], idx: Index, lessonId: string, to: { day: number; order: number }): Result {
  const l = lessons.find((x) => x.id === lessonId)
  if (!l) return { ok: false, error: 'Aula não encontrada.' }
  const from = cellOf(l, idx)
  if (!from) return { ok: false, error: 'Aula fora da grade atual.' }
  if (from.day === to.day && from.order === to.order) return { ok: true, lessons }

  const unitA = unitOf(lessons, idx, lessonId)
  const unitB = new Set<string>()
  for (const id of unitA) {
    const m = lessons.find((x) => x.id === id)!
    const c = cellOf(m, idx)!
    for (const occ of lessonsAt(lessons, idx, { classId: c.classId, day: to.day, order: to.order })) {
      if (unitA.has(occ.id)) continue
      for (const bid of unitOf(lessons, idx, occ.id)) unitB.add(bid)
    }
  }

  const next = new Map(lessons.map((x) => [x.id, x]))
  const relocate = (ids: Set<string>, target: { day: number; order: number }, suffix: string): string | null => {
    for (const id of ids) {
      const m = next.get(id)!
      const classId = idx.assignmentById.get(m.assignmentId)!.classId
      const r = lessonSlot(idx, { classId, day: target.day, order: target.order })
      if ('error' in r) return `${r.error}${suffix}`
      next.set(id, { ...m, day: target.day, slotId: r.slot.id })
    }
    return null
  }
  const errA = relocate(unitA, to, unitA.size > 1 ? ' (aula agrupada)' : '')
  if (errA) return { ok: false, error: errA }
  const errB = relocate(unitB, from, ' (a aula que estava lá não cabe no lugar de origem)')
  if (errB) return { ok: false, error: errB }
  return { ok: true, lessons: lessons.map((x) => next.get(x.id)!) }
}

/** Devolve a aula (e as agrupadas com ela) à paleta. */
export function removeLesson(lessons: Lesson[], idx: Index, lessonId: string): Result {
  const unit = unitOf(lessons, idx, lessonId)
  return { ok: true, lessons: lessons.filter((l) => !unit.has(l.id)) }
}

/** Fixa/desfixa a aula (e as agrupadas com ela). */
export function toggleLock(lessons: Lesson[], idx: Index, lessonId: string): Result {
  const unit = unitOf(lessons, idx, lessonId)
  const l = lessons.find((x) => x.id === lessonId)
  if (!l) return { ok: false, error: 'Aula não encontrada.' }
  const locked = !l.locked
  return { ok: true, lessons: lessons.map((x) => (unit.has(x.id) ? { ...x, locked } : x)) }
}

// ─── Restrições do professor ─────────────────────────────────────────────────

function dayMatches(c: EngineConstraint, day: number): boolean {
  return c.daysOfWeek.length === 0 || c.daysOfWeek.includes(day)
}

/** Mesma regra de src/engine/csp-solver.ts (isPositionBlocked). */
export function constraintBlocks(c: EngineConstraint, slot: StudioSlot): boolean {
  if (!dayMatches(c, slot.day)) return false
  const start = slot.start.slice(0, 5)
  const end = slot.end.slice(0, 5)
  switch (c.type) {
    case 'UNAVAILABLE_SLOT':
      return c.slotOrder !== undefined && slot.order === c.slotOrder
    case 'UNAVAILABLE_PERIOD':
      return c.timeFrom !== undefined && c.timeTo !== undefined && start >= c.timeFrom && start < c.timeTo
    case 'MUST_START_AFTER':
      return c.timeFrom !== undefined && start < c.timeFrom
    case 'MUST_END_BEFORE':
      return c.timeTo !== undefined && end > c.timeTo
    case 'AVOID_DAY':
      return c.daysOfWeek.length > 0
    default:
      return false
  }
}

export function describeConstraint(c: EngineConstraint): string {
  switch (c.type) {
    case 'UNAVAILABLE_SLOT':
      return `não dá aula na ${c.slotOrder}ª aula`
    case 'UNAVAILABLE_PERIOD':
      return `indisponível das ${c.timeFrom} às ${c.timeTo}`
    case 'MUST_START_AFTER':
      return `só começa após ${c.timeFrom}`
    case 'MUST_END_BEFORE':
      return `termina até ${c.timeTo}`
    case 'AVOID_DAY':
      return `não dá aula ${c.daysOfWeek.map((d) => `na ${DAY_NAME[d] ?? d}`).join(', ')}`
    default:
      return c.type
  }
}

/** Restrições do professor que a aula naquele slot feriria (obrigatórias e preferidas). */
export function brokenConstraints(idx: Index, a: StudioAssignment, slot: StudioSlot): StudioConstraint[] {
  const cls = idx.classById.get(a.classId)
  return (idx.constraintsByTeacher.get(a.teacherId) ?? []).filter((c) => {
    if (c.subjectId && c.subjectId !== a.subjectId) return false
    if (c.schoolUnitId && cls && c.schoolUnitId !== cls.unitId) return false
    return constraintBlocks(c, slot)
  })
}

// ─── Estado de cada célula enquanto se arrasta ───────────────────────────────

export type CellStatus = 'free' | 'swap' | 'clash' | 'blocked' | 'warn' | 'invalid' | 'self'

export type DragItem = { assignmentId: string; lessonId?: string }

export type CellVerdict = { status: CellStatus; reasons: string[]; occupied: boolean }

/**
 * O que acontece se a aula arrastada for solta nesta célula: livre, troca, choque de
 * professor (ou rotina da regente), restrição obrigatória ferida, restrição preferida
 * ferida, ou posição impossível. Só olha a aula arrastada no destino — a aula trocada
 * é conferida depois pelo painel de problemas.
 */
export function cellVerdict(lessons: Lesson[], idx: Index, drag: DragItem, cell: CellRef): CellVerdict {
  const a = idx.assignmentById.get(drag.assignmentId)
  if (!a) return { status: 'invalid', reasons: [], occupied: false }
  const r = lessonSlot(idx, cell)
  if ('error' in r) return { status: 'invalid', reasons: [r.error], occupied: false }
  const slot = r.slot
  const occupants = lessonsAt(lessons, idx, cell)
  const moving = drag.lessonId ? unitOf(lessons, idx, drag.lessonId) : new Set<string>()
  if (drag.lessonId && occupants.some((o) => moving.has(o.id))) return { status: 'self', reasons: [], occupied: true }
  const occupied = occupants.some((o) => !moving.has(o.id))
  const reasons: string[] = []
  const interval = slotInterval(slot)

  // Choque de professor: outra aula dele no mesmo dia com horário sobreposto.
  for (const l of lessons) {
    if (l.day !== cell.day || moving.has(l.id)) continue
    const la = idx.assignmentById.get(l.assignmentId)
    const ls = idx.slotById.get(l.slotId)
    if (!la || !ls || la.teacherId !== a.teacherId) continue
    if (la.classId === cell.classId && ls.order === slot.order) continue // é a aula que sai (troca)
    if (a.groupKey && la.groupKey === a.groupKey && ls.order === slot.order) continue // agrupada: mesma aula
    if (overlaps(interval, slotInterval(ls))) {
      const cls = idx.classById.get(la.classId)
      reasons.push(`${a.teacherName} já está em ${cls?.name ?? 'outra turma'} (${la.subjectName}, ${ls.order}ª, ${slotTime(ls)})`)
    }
  }
  for (const rt of idx.routines.get(`${a.teacherId}|${cell.day}`) ?? []) {
    if (overlaps(interval, slotInterval(rt.slot))) {
      reasons.push(`${a.teacherName} conduz "${rt.slot.label || 'rotina'}" em ${rt.className} (${slotTime(rt.slot)})`)
    }
  }
  if (reasons.length > 0) return { status: 'clash', reasons, occupied }

  const broken = brokenConstraints(idx, a, slot)
  const hard = broken.filter((c) => c.priority === 'MANDATORY')
  if (hard.length > 0) {
    return { status: 'blocked', reasons: hard.map((c) => `${a.teacherName} ${describeConstraint(c)}`), occupied }
  }
  if (broken.length > 0) {
    return { status: 'warn', reasons: broken.map((c) => `${a.teacherName} prefere: ${describeConstraint(c)}`), occupied }
  }
  return { status: occupied ? 'swap' : 'free', reasons: [], occupied }
}

// ─── Problemas ao vivo ───────────────────────────────────────────────────────

export type ProblemKind = 'clash' | 'routine' | 'blocked' | 'missing' | 'extra' | 'warn' | 'no-teacher' | 'no-grid'

export type Problem = {
  kind: ProblemKind
  severity: 'error' | 'warn' | 'info'
  title: string
  detail: string
  cells: CellRef[]
  classId?: string
  teacherId?: string
  /** Chave estável para a lista (React) e para ignorar repetição. */
  key: string
}

export type ProblemSummary = { errors: number; warnings: number; missing: number }

export function summarize(problems: Problem[]): ProblemSummary {
  let errors = 0
  let warnings = 0
  let missing = 0
  for (const p of problems) {
    if (p.kind === 'missing') missing++
    else if (p.severity === 'error') errors++
    else warnings++
  }
  return { errors, warnings, missing }
}

/**
 * Problemas do rascunho inteiro, na hora: choques de professor e de rotina, restrições
 * feridas, aulas faltando ou sobrando por disciplina, disciplinas sem professor e turmas
 * sem grade. As regras que dependem do conjunto (máximo por dia, aulas seguidas, nota)
 * vêm do motor, no servidor, a cada salvamento.
 */
export function findProblems(lessons: Lesson[], idx: Index, data: StudioData): Problem[] {
  const out: Problem[] = []

  type Item = { kind: 'lesson'; lesson: Lesson } | { kind: 'routine'; slot: StudioSlot; className: string; teacherName: string }
  const items: TimedItem<Item>[] = []
  for (const l of lessons) {
    const a = idx.assignmentById.get(l.assignmentId)
    const s = idx.slotById.get(l.slotId)
    if (!a || !s) continue
    items.push({ teacherId: a.teacherId, day: l.day, interval: slotInterval(s), owner: ownerOf(l, idx), item: { kind: 'lesson', lesson: l } })
  }
  for (const c of data.classes) {
    if (!c.homeroomTeacherId) continue
    for (const s of c.slots) {
      if (s.type !== 'ROUTINE') continue
      items.push({
        teacherId: c.homeroomTeacherId,
        day: s.day,
        interval: slotInterval(s),
        owner: `r:${s.id}`,
        item: { kind: 'routine', slot: s, className: c.name, teacherName: c.homeroomTeacherName ?? 'Regente' },
      })
    }
  }
  for (const cluster of findTeacherClashes(items)) {
    const parts: string[] = []
    const cells: CellRef[] = []
    let teacherName = ''
    let teacherId = ''
    let routine = false
    for (const { item, day } of cluster) {
      if (item.kind === 'routine') {
        routine = true
        teacherName = item.teacherName
        parts.push(`${item.className}: ${item.slot.label || 'rotina'} (${slotTime(item.slot)})`)
        cells.push({ classId: item.slot.classId, day, order: item.slot.order })
        continue
      }
      const a = idx.assignmentById.get(item.lesson.assignmentId)!
      const s = idx.slotById.get(item.lesson.slotId)!
      teacherName = a.teacherName
      teacherId = a.teacherId
      parts.push(`${idx.classById.get(a.classId)?.name ?? '—'} ${s.order}ª (${slotTime(s)})`)
      cells.push({ classId: a.classId, day, order: s.order })
    }
    const day = cluster[0]!.day
    out.push({
      kind: routine ? 'routine' : 'clash',
      severity: 'error',
      title: routine ? `${teacherName} em aula durante a rotina` : `Choque: ${teacherName}`,
      detail: `${DAY_SHORT[day]} — ${parts.join(' × ')}`,
      cells,
      classId: cells[0]?.classId,
      teacherId: teacherId || undefined,
      key: `clash:${cluster.map((c) => c.owner).sort().join('+')}`,
    })
  }

  // Restrições do professor.
  for (const l of lessons) {
    const a = idx.assignmentById.get(l.assignmentId)
    const s = idx.slotById.get(l.slotId)
    if (!a || !s) continue
    for (const c of brokenConstraints(idx, a, s)) {
      const hard = c.priority === 'MANDATORY'
      out.push({
        kind: hard ? 'blocked' : 'warn',
        severity: hard ? 'error' : 'warn',
        title: `${a.teacherName} ${describeConstraint(c)}`,
        detail: `${a.subjectName} em ${idx.classById.get(a.classId)?.name ?? '—'}, ${DAY_SHORT[l.day]} ${s.order}ª (${slotTime(s)})${hard ? '' : ' — preferência'}`,
        cells: [{ classId: a.classId, day: l.day, order: s.order }],
        classId: a.classId,
        teacherId: a.teacherId,
        key: `c:${c.id}:${l.id}`,
      })
    }
  }

  // Aulas faltando / sobrando por disciplina (só turmas com grade).
  const counts = new Map<string, number>()
  for (const l of lessons) counts.set(l.assignmentId, (counts.get(l.assignmentId) ?? 0) + 1)
  for (const a of data.assignments) {
    const cls = idx.classById.get(a.classId)
    if (!cls?.gridId) continue
    const n = counts.get(a.id) ?? 0
    if (n < a.weekly) {
      out.push({
        kind: 'missing',
        severity: 'info',
        title: `${cls.name}: falta${a.weekly - n > 1 ? 'm' : ''} ${a.weekly - n} de ${a.subjectName}`,
        detail: `${n} de ${a.weekly} aulas colocadas — ${a.teacherName}`,
        cells: [],
        classId: a.classId,
        teacherId: a.teacherId,
        key: `missing:${a.id}`,
      })
    } else if (n > a.weekly) {
      out.push({
        kind: 'extra',
        severity: 'error',
        title: `${cls.name}: ${a.subjectName} com ${n} aulas (o cadastro prevê ${a.weekly})`,
        detail: 'Devolva o excedente à paleta.',
        cells: lessons.filter((l) => l.assignmentId === a.id).map((l) => cellOf(l, idx)!).filter(Boolean),
        classId: a.classId,
        teacherId: a.teacherId,
        key: `extra:${a.id}`,
      })
    }
  }

  for (const u of data.unassigned) {
    const cls = idx.classById.get(u.classId)
    if (!cls?.gridId) continue
    out.push({
      kind: 'no-teacher',
      severity: 'warn',
      title: `${cls.name}: ${u.subjectName} sem professor`,
      detail: `${u.weekly} aula(s) por semana sem ninguém para dar — atribua em Cadastros.`,
      cells: [],
      classId: u.classId,
      key: `nt:${u.classSubjectId}`,
    })
  }
  for (const c of data.classes) {
    if (c.gridId) continue
    out.push({
      kind: 'no-grid',
      severity: 'warn',
      title: `${c.name} sem grade horária nesta vigência`,
      detail: 'A turma fica fora do horário até ter uma grade.',
      cells: [],
      classId: c.id,
      key: `ng:${c.id}`,
    })
  }

  const rank: Record<Problem['severity'], number> = { error: 0, warn: 1, info: 2 }
  out.sort((x, y) => rank[x.severity] - rank[y.severity] || x.title.localeCompare(y.title, 'pt-BR'))
  return out
}

/** Formato gravado no banco e aceito pelo validador do motor. */
export function toPlaced(lessons: Lesson[]) {
  return lessons.map((l) => ({ assignmentId: l.assignmentId, day: l.day, slotId: l.slotId, locked: l.locked }))
}
