import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { db } from '@/lib/db'
import { requireProfile } from '@/lib/auth/session'
import { getSelectedYear, YEAR_STATUS_LABELS } from '@/lib/academic-year'

function Kpi({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="card flex min-w-0 flex-col gap-1">
      <span className="text-xs text-cinza">{label}</span>
      <span className="text-2xl font-semibold tabular-nums text-marinho">{value}</span>
      {sub && <span className="truncate text-xs text-cinza">{sub}</span>}
    </div>
  )
}

const ACTIONS = [
  { href: '/dashboard/cadastros?tipo=turmas', title: 'Turmas', text: 'Turmas do ano por unidade e segmento.' },
  { href: '/dashboard/cadastros?aba=mapa', title: 'Mapa de cadastros', text: 'Unidades, segmentos, turmas e quem dá aula de quê.' },
  { href: '/dashboard/schedules', title: 'Horários gerados', text: 'Horários do ano e o horário de referência.' },
  { href: '/dashboard/diaries', title: 'Verificação de diários', text: 'Conferência mês a mês dos diários.' },
]

export default async function DashboardPage() {
  const { tenant_id } = await requireProfile()
  const selected = await getSelectedYear(tenant_id)

  const row = await db.one<{
    units: number
    teachers: number
    classes: number
    assignments: number
    pending: number
    schedules: number
  }>(
    `SELECT
       (SELECT count(*) FROM school_units WHERE tenant_id = $1 AND active)::int AS units,
       (SELECT count(*) FROM teachers WHERE tenant_id = $1 AND active)::int AS teachers,
       (SELECT count(*) FROM class_groups WHERE tenant_id = $1 AND year = $2 AND active)::int AS classes,
       (SELECT count(*) FROM teaching_assignments ta
          JOIN class_subjects cs ON cs.id = ta.class_subject_id
          JOIN class_groups cg   ON cg.id = cs.class_group_id
         WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active)::int AS assignments,
       (SELECT count(*) FROM class_subjects cs
          JOIN class_groups cg ON cg.id = cs.class_group_id
         WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active
           AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_subject_id = cs.id))::int AS pending,
       (SELECT count(*) FROM generated_schedules
         WHERE tenant_id = $1 AND academic_year = $2 AND deleted_at IS NULL AND status = 'COMPLETED')::int AS schedules`,
    [tenant_id, selected.year],
  )
  const c = row ?? { units: 0, teachers: 0, classes: 0, assignments: 0, pending: 0, schedules: 0 }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="page-title">Visão geral</h1>
        <p className="mt-1 text-sm text-cinza">
          Ano letivo de <b className="text-marinho">{selected.year}</b> · {YEAR_STATUS_LABELS[selected.status].toLowerCase()}
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="section-title">Ano letivo de {selected.year}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Turmas ativas" value={c.classes} />
          <Kpi label="Atribuições" value={c.assignments} sub={c.pending ? `${c.pending} disciplina(s) sem professor` : 'todas com professor'} />
          <Kpi label="Horários gerados" value={c.schedules} />
          <Kpi label="Professores ativos" value={c.teachers} sub={`${c.units} unidade(s)`} />
        </div>
        {c.classes === 0 && (
          <div className="card card-muted flex flex-wrap items-center justify-between gap-3 text-sm text-cinza">
            <span>Ainda não há turmas em {selected.year}.</span>
            <Link href="/dashboard/cadastros?tipo=anos" className="btn-gold min-h-9 px-3">
              Preparar a partir de outro ano
            </Link>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="section-title">Atalhos</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {ACTIONS.map((a) => (
            <Link key={a.href} href={a.href} className="card-acao group">
              <span>
                <span className="block font-semibold">{a.title}</span>
                <span className="mt-1 block text-xs opacity-75">{a.text}</span>
              </span>
              <span className="card-acao-seta" aria-hidden>
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
