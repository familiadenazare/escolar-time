import { applyHardConstraints, buildVariables, solve, type FixedLesson } from './csp-solver'
import { loadEngineInput } from './data-loader'
import { optimize, scoreSolution } from './optimizer'
import type { EngineInput, EngineResult } from './types'
import { validateEngineInput } from './validator'
import {
  validateSolution,
  type PlacedLesson,
  type SolutionValidationResult,
} from './solution-validator'

// Tratar aulas agrupadas (group_key) como decisão conjunta deixa o CSP genuinamente mais
// restrito (a busca precisa casar vários professores/turmas no mesmo slot em vez de tratá-los
// como independentes) — medido contra os dados reais da Unidade I, o solve completo (274/274
// aulas) leva ~31s, e o optimize() mais ~3s. 25s cortava a busca em ~99% (271/274). 40s dá
// folga confortável ainda bem dentro do maxDuration=60s da rota de geração.
const SOLVE_TIMEOUT_MS = 40000

export interface GenerateScheduleOptions {
  name: string
  baselineScheduleId?: string
  baselineWeight?: number
  /** Vigência das grades horárias; undefined = a mais recente de cada turma. */
  vigencia?: string | null
  /** Ano letivo: só as turmas desse ano entram no horário. */
  academicYear?: number
}

export async function generateSchedule(
  tenantId: string,
  options: GenerateScheduleOptions
): Promise<EngineResult> {
  const startedAt = Date.now()

  // 1. Load input
  let input: EngineInput
  try {
    input = await loadEngineInput(
      tenantId,
      options.baselineScheduleId,
      options.baselineWeight ?? 0.5,
      options.vigencia,
      options.academicYear
    )
  } catch (err) {
    return {
      status: 'INFEASIBLE',
      score: 0,
      violations: [],
      stats: {
        totalLessons: 0,
        allocatedLessons: 0,
        durationMs: Date.now() - startedAt,
        backtracks: 0,
        optimizationIterations: 0,
      },
      validationErrors: [(err as Error).message],
    }
  }

  // 2. Validate
  const { valid, errors, warnings } = validateEngineInput(input)
  const totalLessons = input.classGroups.reduce(
    (sum, cg) => sum + cg.assignments.reduce((s, a) => s + a.weeklyLessons, 0),
    0
  )

  if (!valid) {
    return {
      status: 'INFEASIBLE',
      score: 0,
      violations: [],
      stats: {
        totalLessons,
        allocatedLessons: 0,
        durationMs: Date.now() - startedAt,
        backtracks: 0,
        optimizationIterations: 0,
      },
      validationErrors: errors,
      warnings,
    }
  }

  // 3. Build CSP variables + apply hard constraints
  const variables = applyHardConstraints(buildVariables(input), input)

  // Quick infeasibility check: any variable with empty domain
  if (variables.some((v) => v.domain.length === 0)) {
    return {
      status: 'INFEASIBLE',
      score: 0,
      violations: [],
      stats: {
        totalLessons,
        allocatedLessons: 0,
        durationMs: Date.now() - startedAt,
        backtracks: 0,
        optimizationIterations: 0,
      },
      validationErrors: [
        'Algumas aulas não possuem horário disponível após aplicar restrições obrigatórias. ' +
          'Revise as restrições MANDATORY dos professores envolvidos.',
      ],
      warnings,
    }
  }

  // 4. Solve (CSP backtracking)
  const { solution: initialSolution, backtracks } = solve(input, SOLVE_TIMEOUT_MS)

  if (!initialSolution || initialSolution.entries.length === 0) {
    return {
      status: 'INFEASIBLE',
      score: 0,
      violations: [],
      stats: {
        totalLessons,
        allocatedLessons: 0,
        durationMs: Date.now() - startedAt,
        backtracks,
        optimizationIterations: 0,
      },
      validationErrors: [
        'Não foi possível encontrar uma alocação que satisfaça todas as restrições obrigatórias.',
      ],
      warnings,
    }
  }

  const allocatedFromCsp = initialSolution.entries.length
  const isPartial = allocatedFromCsp < totalLessons

  // 5. Optimize (skip if partial — optimization assumes full solution)
  const optimizationIterations = isPartial ? 0 : 500 * (3 + 1)
  const optimized = isPartial ? initialSolution : optimize(initialSolution, input)

  // 6. Score
  const { score, violations } = scoreSolution(optimized, input)

  // 7. Baseline similarity
  let baselineSimilarity: number | undefined
  if (input.baseline && input.baseline.entries.length > 0) {
    const baselineKeys = new Set(
      input.baseline.entries.map((e) => `${e.assignmentId}:${e.day}:${e.slotId}`)
    )
    const matches = optimized.entries.filter((e) =>
      baselineKeys.has(`${e.assignmentId}:${e.day}:${e.slotId}`)
    ).length
    baselineSimilarity = matches / input.baseline.entries.length
  }

  return {
    status: isPartial ? 'PARTIAL' : 'SUCCESS',
    solution: { ...optimized, score, violations },
    score,
    violations,
    baselineSimilarity,
    warnings: isPartial
      ? [
          `Apenas ${optimized.entries.length} de ${totalLessons} aulas foram alocadas dentro do tempo limite.`,
          ...warnings,
        ]
      : warnings,
    stats: {
      totalLessons,
      allocatedLessons: optimized.entries.length,
      durationMs: Date.now() - startedAt,
      backtracks,
      optimizationIterations,
    },
  }
}

export type { EngineInput, EngineResult, ScheduleSolution } from './types'

// ─── Completar automaticamente (Estúdio) ─────────────────────────────────────

const COMPLETE_TIMEOUT_MS = 40000

export interface CompleteScheduleOptions {
  /** Rascunho de onde vêm as aulas: ele mesmo é o baseline (o motor tenta manter o que já estava). */
  draftScheduleId: string
  /** Aulas fixadas pelo usuário: ficam exatamente onde estão. */
  fixed: FixedLesson[]
  vigencia?: string | null
  academicYear?: number
}

export interface CompleteScheduleResult {
  status: 'SUCCESS' | 'PARTIAL' | 'INFEASIBLE'
  entries: { assignmentId: string; day: number; slotId: string }[]
  /** Aulas fixadas que o motor não conseguiu manter. */
  unpinned: FixedLesson[]
  errors: string[]
  warnings: string[]
  stats: { totalLessons: number; allocatedLessons: number; durationMs: number }
}

/**
 * Preenche o rascunho: mantém as aulas fixadas, prefere manter as demais onde estavam (o
 * rascunho entra como baseline com peso alto) e aloca o que falta.
 */
export async function completeSchedule(tenantId: string, options: CompleteScheduleOptions): Promise<CompleteScheduleResult> {
  const startedAt = Date.now()
  const fail = (errors: string[], warnings: string[] = [], total = 0): CompleteScheduleResult => ({
    status: 'INFEASIBLE',
    entries: [],
    unpinned: [],
    errors,
    warnings,
    stats: { totalLessons: total, allocatedLessons: 0, durationMs: Date.now() - startedAt },
  })

  let input: EngineInput
  try {
    input = await loadEngineInput(tenantId, options.draftScheduleId, 0.9, options.vigencia, options.academicYear)
  } catch (err) {
    return fail([(err as Error).message])
  }
  const { valid, errors, warnings } = validateEngineInput(input)
  const totalLessons = input.classGroups.reduce((sum, cg) => sum + cg.assignments.reduce((s, a) => s + a.weeklyLessons, 0), 0)
  if (!valid) return fail(errors, warnings, totalLessons)

  const variables = applyHardConstraints(buildVariables(input), input)
  if (variables.some((v) => v.domain.length === 0)) {
    return fail(
      ['Algumas aulas não possuem horário disponível após aplicar as restrições obrigatórias. Revise as restrições dos professores envolvidos.'],
      warnings,
      totalLessons
    )
  }

  const { solution, unpinned } = solve(input, COMPLETE_TIMEOUT_MS, options.fixed)
  if (!solution || solution.entries.length === 0) {
    return fail(['Não foi possível encontrar uma alocação que respeite as aulas fixadas e as restrições obrigatórias.'], warnings, totalLessons)
  }

  const isPartial = solution.entries.length < totalLessons
  // Variáveis das aulas fixadas: o otimizador não mexe nelas.
  const fixedKeys = new Set(options.fixed.map((f) => `${f.assignmentId}:${f.day}:${f.slotId}`))
  const frozen = new Set(solution.entries.filter((e) => fixedKeys.has(`${e.assignmentId}:${e.day}:${e.slotId}`)).map((e) => e.lessonVariableId))
  const optimized = isPartial ? solution : optimize(solution, input, { frozen })

  return {
    status: isPartial ? 'PARTIAL' : 'SUCCESS',
    entries: optimized.entries.map((e) => ({ assignmentId: e.assignmentId, day: e.day, slotId: e.slotId })),
    unpinned,
    errors: [],
    warnings: isPartial
      ? [`Apenas ${optimized.entries.length} de ${totalLessons} aulas couberam dentro do tempo limite.`, ...warnings]
      : warnings,
    stats: { totalLessons, allocatedLessons: optimized.entries.length, durationMs: Date.now() - startedAt },
  }
}

// ─── Validação de horário editado manualmente ─────────────────────────────────

/**
 * Valida um horário completo contra os cadastros atuais. `baselineScheduleId` deve ser o
 * mesmo baseline usado na geração original, para que a nota recalculada seja comparável.
 */
export async function validateEditedSchedule(
  tenantId: string,
  lessons: PlacedLesson[],
  baselineScheduleId?: string,
  baselineWeight?: number,
  vigencia?: string | null,
  /** Ano letivo do horário; só as turmas dele são validadas. */
  academicYear?: number
): Promise<SolutionValidationResult> {
  const input = await loadEngineInput(tenantId, baselineScheduleId, baselineWeight ?? 0.5, vigencia, academicYear)
  return validateSolution(lessons, input)
}

export type { PlacedLesson, SolutionValidationResult, HardViolation } from './solution-validator'
