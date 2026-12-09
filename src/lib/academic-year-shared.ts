/** Partes do ano letivo que o navegador também usa (sem acesso ao banco). */

export const YEAR_COOKIE = 'ano_letivo'

export type YearStatus = 'PLANEJAMENTO' | 'EM_CURSO' | 'ENCERRADO'

export type AcademicYear = {
  year: number
  status: YearStatus
  copied_from: number | null
}

export const YEAR_STATUS_LABELS: Record<YearStatus, string> = {
  PLANEJAMENTO: 'Em planejamento',
  EM_CURSO: 'Em curso',
  ENCERRADO: 'Encerrado',
}

/** Classes do selo de situação, nas cores da Preceptoria. */
export const YEAR_STATUS_CHIP: Record<YearStatus, string> = {
  PLANEJAMENTO: 'bg-dourado/20 text-dourado-escuro ring-dourado/40',
  EM_CURSO: 'bg-verde/10 text-verde ring-verde/25',
  ENCERRADO: 'bg-areia text-cinza ring-areia-escura',
}
