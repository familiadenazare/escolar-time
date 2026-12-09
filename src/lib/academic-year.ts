/**
 * Ano letivo selecionado. Turmas, disciplinas da turma, atribuições, grades e
 * horários gerados são vistos um ano por vez; o seletor do menu grava o ano
 * escolhido num cookie. Sem escolha (ou escolha inválida), vale o ano "em curso".
 *
 * Só para o servidor (páginas, server actions e rotas de API).
 */
import { cache } from 'react'
import { cookies } from 'next/headers'
import { db, type Queryable } from '@/lib/db'
import { YEAR_COOKIE, type AcademicYear, type YearStatus } from '@/lib/academic-year-shared'

export { YEAR_COOKIE, YEAR_STATUS_LABELS, type AcademicYear, type YearStatus } from '@/lib/academic-year-shared'

/**
 * Anos do colégio, do mais recente ao mais antigo. Um ano que tenha turmas mas
 * ainda não esteja em academic_years (turma criada por fora) também aparece.
 */
export const listAcademicYears = cache(async (tenantId: string): Promise<AcademicYear[]> => {
  return db.query<AcademicYear>(
    `SELECT year, status, copied_from FROM academic_years WHERE tenant_id = $1
     UNION ALL
     SELECT DISTINCT cg.year, 'EM_CURSO', NULL::int
       FROM class_groups cg
      WHERE cg.tenant_id = $1
        AND NOT EXISTS (SELECT 1 FROM academic_years a WHERE a.tenant_id = cg.tenant_id AND a.year = cg.year)
     ORDER BY year DESC`,
    [tenantId],
  )
})

/** Ano padrão: o "em curso" mais recente; senão o ano do calendário; senão o mais recente. */
export function defaultYear(years: AcademicYear[], today = new Date()): number {
  const current = years.find((y) => y.status === 'EM_CURSO')
  if (current) return current.year
  const calendar = today.getFullYear()
  if (years.length === 0 || years.some((y) => y.year === calendar)) return calendar
  return years[0].year
}

export type SelectedYear = {
  year: number
  status: YearStatus
  years: AcademicYear[]
}

/** Ano letivo que a pessoa está vendo (cookie do seletor), validado contra a lista. */
export const getSelectedYear = cache(async (tenantId: string): Promise<SelectedYear> => {
  const years = await listAcademicYears(tenantId)
  const store = await cookies()
  const requested = Number.parseInt(store.get(YEAR_COOKIE)?.value ?? '', 10)
  const year = years.some((y) => y.year === requested) ? requested : defaultYear(years)
  const status = years.find((y) => y.year === year)?.status ?? 'EM_CURSO'
  return { year, status, years }
})

/** Garante a linha do ano em academic_years (turma criada num ano novo pelo formulário). */
export async function ensureAcademicYear(q: Queryable, tenantId: string, year: number): Promise<void> {
  await q.query(
    `INSERT INTO academic_years (tenant_id, year, status)
     VALUES ($1, $2::int, CASE WHEN $2::int < extract(year FROM now())::int THEN 'ENCERRADO'
                               WHEN $2::int = extract(year FROM now())::int THEN 'EM_CURSO'
                               ELSE 'PLANEJAMENTO' END)
     ON CONFLICT (tenant_id, year) DO NOTHING`,
    [tenantId, year],
  )
}
