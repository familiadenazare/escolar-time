import { describe, expect, it } from 'vitest'
import {
  buildIndex,
  cellVerdict,
  findProblems,
  moveLesson,
  placeLesson,
  removeLesson,
  summarize,
  toggleLock,
  type Lesson,
  type StudioClass,
  type StudioData,
  type StudioSlot,
} from './model'

/** Grade de 2 dias × (2 aulas, intervalo, 1 aula). `offset` desloca os horários (turmas com grades diferentes). */
function grid(classId: string, offset = 0, routineAt?: { day: number; order: number }): StudioSlot[] {
  const slots: StudioSlot[] = []
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  for (const day of [1, 2]) {
    let t = 7 * 60 + offset
    const push = (order: number, minutes: number, type: StudioSlot['type'], label: string | null = null) => {
      slots.push({ id: `${classId}-${day}-${order}`, classId, day, order, start: hhmm(t), end: hhmm(t + minutes), type, label })
      t += minutes
    }
    push(1, 50, routineAt && routineAt.day === day && routineAt.order === 1 ? 'ROUTINE' : 'LESSON', 'Leitura')
    push(2, 50, 'LESSON')
    push(3, 20, 'BREAK')
    push(4, 50, 'LESSON')
  }
  return slots
}

function cls(id: string, name: string, slots: StudioSlot[], homeroom?: { id: string; name: string }): StudioClass {
  return {
    id,
    name,
    unitId: 'u1',
    unitName: 'Unidade I',
    segmentId: null,
    segmentName: null,
    segmentColor: null,
    shift: 'MORNING',
    homeroomTeacherId: homeroom?.id ?? null,
    homeroomTeacherName: homeroom?.name ?? null,
    gridId: `g-${id}`,
    slots,
  }
}

const data: StudioData = {
  classes: [cls('A', '1º A', grid('A')), cls('B', '1º B', grid('B', 25), { id: 'ana', name: 'Ana' })],
  assignments: [
    { id: 'mat-A', classSubjectId: 'cs-mat-A', classId: 'A', subjectId: 'mat', subjectName: 'Matemática', subjectColor: null, teacherId: 'ana', teacherName: 'Ana', weekly: 2, allowDouble: false, groupKey: null },
    { id: 'por-A', classSubjectId: 'cs-por-A', classId: 'A', subjectId: 'por', subjectName: 'Português', subjectColor: null, teacherId: 'bia', teacherName: 'Bia', weekly: 1, allowDouble: false, groupKey: null },
    { id: 'mat-B', classSubjectId: 'cs-mat-B', classId: 'B', subjectId: 'mat', subjectName: 'Matemática', subjectColor: null, teacherId: 'ana', teacherName: 'Ana', weekly: 1, allowDouble: false, groupKey: null },
    { id: 'ing-A', classSubjectId: 'cs-ing-A', classId: 'A', subjectId: 'ing', subjectName: 'Inglês', subjectColor: null, teacherId: 'cid', teacherName: 'Cid', weekly: 1, allowDouble: false, groupKey: 'ing' },
    { id: 'ing-B', classSubjectId: 'cs-ing-B', classId: 'B', subjectId: 'ing', subjectName: 'Inglês', subjectColor: null, teacherId: 'cid', teacherName: 'Cid', weekly: 1, allowDouble: false, groupKey: 'ing' },
  ],
  unassigned: [],
  teachers: [],
  constraints: [
    { id: 'c1', teacherId: 'bia', type: 'AVOID_DAY', priority: 'MANDATORY', weight: 1, daysOfWeek: [2] },
    { id: 'c2', teacherId: 'ana', type: 'UNAVAILABLE_SLOT', priority: 'PREFERRED', weight: 1, daysOfWeek: [1], slotOrder: 1 },
  ],
}
const idx = buildIndex(data)
const at = (classId: string, day: number, order: number) => ({ classId, day, order })

function ok(r: ReturnType<typeof placeLesson>): Lesson[] {
  if (!r.ok) throw new Error(r.error)
  return r.lessons
}

describe('placeLesson', () => {
  it('coloca a aula numa célula livre', () => {
    const lessons = ok(placeLesson([], idx, 'mat-A', at('A', 1, 1)))
    expect(lessons).toHaveLength(1)
    expect(lessons[0]).toMatchObject({ assignmentId: 'mat-A', day: 1, slotId: 'A-1-1', locked: false })
  })
  it('recusa intervalo, dia inexistente e turma errada', () => {
    expect(placeLesson([], idx, 'mat-A', at('A', 1, 3))).toMatchObject({ ok: false, error: expect.stringContaining('intervalo') })
    expect(placeLesson([], idx, 'mat-A', at('A', 5, 1))).toMatchObject({ ok: false })
    expect(placeLesson([], idx, 'mat-B', at('A', 1, 1))).toMatchObject({ ok: false, error: expect.stringContaining('outra turma') })
  })
  it('em célula ocupada, a aula que estava lá volta para a paleta', () => {
    const l1 = ok(placeLesson([], idx, 'mat-A', at('A', 1, 1)))
    const l2 = ok(placeLesson(l1, idx, 'por-A', at('A', 1, 1)))
    expect(l2).toHaveLength(1)
    expect(l2[0]!.assignmentId).toBe('por-A')
  })
  it('aula agrupada entra junto nas outras turmas do grupo', () => {
    const lessons = ok(placeLesson([], idx, 'ing-A', at('A', 2, 2)))
    expect(lessons.map((l) => l.assignmentId).sort()).toEqual(['ing-A', 'ing-B'])
    expect(lessons.find((l) => l.assignmentId === 'ing-B')!.slotId).toBe('B-2-2')
  })
})

describe('moveLesson', () => {
  it('move para célula vaga e troca com célula ocupada', () => {
    let lessons = ok(placeLesson([], idx, 'mat-A', at('A', 1, 1)))
    lessons = ok(placeLesson(lessons, idx, 'por-A', at('A', 1, 2)))
    const mat = lessons.find((l) => l.assignmentId === 'mat-A')!
    lessons = ok(moveLesson(lessons, idx, mat.id, { day: 1, order: 4 }))
    expect(lessons.find((l) => l.id === mat.id)!.slotId).toBe('A-1-4')
    lessons = ok(moveLesson(lessons, idx, mat.id, { day: 1, order: 2 }))
    expect(lessons.find((l) => l.id === mat.id)!.slotId).toBe('A-1-2')
    expect(lessons.find((l) => l.assignmentId === 'por-A')!.slotId).toBe('A-1-4')
  })
  it('aula agrupada move as duas turmas e troca com o que houver lá', () => {
    let lessons = ok(placeLesson([], idx, 'ing-A', at('A', 1, 1)))
    lessons = ok(placeLesson(lessons, idx, 'mat-B', at('B', 2, 2)))
    const ingA = lessons.find((l) => l.assignmentId === 'ing-A')!
    lessons = ok(moveLesson(lessons, idx, ingA.id, { day: 2, order: 2 }))
    expect(lessons.find((l) => l.assignmentId === 'ing-A')!.slotId).toBe('A-2-2')
    expect(lessons.find((l) => l.assignmentId === 'ing-B')!.slotId).toBe('B-2-2')
    expect(lessons.find((l) => l.assignmentId === 'mat-B')!.slotId).toBe('B-1-1')
  })
  it('recusa mover para intervalo', () => {
    const lessons = ok(placeLesson([], idx, 'mat-A', at('A', 1, 1)))
    expect(moveLesson(lessons, idx, lessons[0]!.id, { day: 1, order: 3 })).toMatchObject({ ok: false })
  })
})

describe('removeLesson / toggleLock', () => {
  it('devolve à paleta a aula e as agrupadas; fixa o grupo inteiro', () => {
    let lessons = ok(placeLesson([], idx, 'ing-A', at('A', 1, 1)))
    lessons = ok(placeLesson(lessons, idx, 'mat-A', at('A', 1, 2)))
    const ing = lessons.find((l) => l.assignmentId === 'ing-A')!
    const locked = ok(toggleLock(lessons, idx, ing.id))
    expect(locked.filter((l) => l.locked).map((l) => l.assignmentId).sort()).toEqual(['ing-A', 'ing-B'])
    const removed = ok(removeLesson(lessons, idx, ing.id))
    expect(removed.map((l) => l.assignmentId)).toEqual(['mat-A'])
  })
})

describe('cellVerdict', () => {
  it('livre, troca, inválida e a própria célula', () => {
    const lessons = ok(placeLesson([], idx, 'por-A', at('A', 1, 2)))
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 4)).status).toBe('free')
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 2)).status).toBe('swap')
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 3)).status).toBe('invalid')
    expect(cellVerdict(lessons, idx, { assignmentId: 'por-A', lessonId: lessons[0]!.id }, at('A', 1, 2)).status).toBe('self')
  })
  it('choque por sobreposição de horário real, não pelo número da aula', () => {
    // Ana dá Matemática no 1º B na 1ª aula (07:25–08:15); no 1º A a 1ª é 07:00–07:50 (sobrepõe)
    // e a 2ª é 07:50–08:40 (também sobrepõe). A 4ª (09:00) não.
    const lessons = ok(placeLesson([], idx, 'mat-B', at('B', 1, 1)))
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 1)).status).toBe('clash')
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 2)).status).toBe('clash')
    expect(cellVerdict(lessons, idx, { assignmentId: 'mat-A' }, at('A', 1, 4)).status).toBe('free')
  })
  it('restrição obrigatória bloqueia; preferida só avisa', () => {
    expect(cellVerdict([], idx, { assignmentId: 'por-A' }, at('A', 2, 1)).status).toBe('blocked')
    const v = cellVerdict([], idx, { assignmentId: 'mat-A' }, at('A', 1, 1))
    expect(v.status).toBe('warn')
    expect(v.reasons[0]).toContain('prefere')
  })
  it('rotina da regente ocupa a professora', () => {
    const withRoutine: StudioData = {
      ...data,
      classes: [data.classes[0]!, cls('B', '1º B', grid('B', 0, { day: 1, order: 1 }), { id: 'ana', name: 'Ana' })],
    }
    const i2 = buildIndex(withRoutine)
    expect(cellVerdict([], i2, { assignmentId: 'mat-A' }, at('A', 1, 1)).status).toBe('clash')
    expect(cellVerdict([], i2, { assignmentId: 'mat-A' }, at('A', 1, 2)).status).toBe('free')
  })
})

describe('findProblems', () => {
  it('lista choques, restrições e aulas faltando', () => {
    let lessons = ok(placeLesson([], idx, 'mat-B', at('B', 1, 1))) // Ana, 07:25–08:15 (fere a preferência dela)
    lessons = ok(placeLesson(lessons, idx, 'mat-A', at('A', 1, 1))) // Ana, 07:00–07:50: choca com o 1º B e fere a preferência
    lessons = ok(placeLesson(lessons, idx, 'por-A', at('A', 2, 1))) // Bia não dá aula na terça (obrigatória)
    const problems = findProblems(lessons, idx, data)
    const kinds = problems.map((p) => p.kind)
    expect(kinds).toContain('clash')
    expect(kinds).toContain('blocked')
    expect(kinds).toContain('warn')
    expect(problems.filter((p) => p.kind === 'missing').map((p) => p.title)).toEqual([
      '1º A: falta 1 de Inglês',
      '1º A: falta 1 de Matemática',
      '1º B: falta 1 de Inglês',
    ])
    const s = summarize(problems)
    expect(s).toEqual({ errors: 2, warnings: 2, missing: 3 })
    const clash = problems.find((p) => p.kind === 'clash')!
    expect(clash.cells).toHaveLength(2)
  })
  it('sem aulas colocadas, só falta tudo', () => {
    const problems = findProblems([], idx, data)
    expect(problems.every((p) => p.kind === 'missing')).toBe(true)
    expect(problems).toHaveLength(5)
  })
})
