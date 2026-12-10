import Link from 'next/link'
import { requireProfile } from '@/lib/auth/session'
import { getSelectedYear, YEAR_STATUS_LABELS } from '@/lib/academic-year'
import { listActiveSegments, listActiveSubjects, listActiveTeachers, listActiveUnits } from '@/lib/queries'
import { isEntityType, loadCounts, loadItems, type EntityType } from '@/lib/cadastros-data'
import { loadYearsData } from '@/lib/years-data'
import { loadMapa } from '@/lib/mapa-data'
import { Gerenciar } from '@/components/cadastros/gerenciar'
import { Mapa } from '@/components/cadastros/mapa'
import { YearsManager } from '@/components/years/years-manager'
import { cn } from '@/lib/utils'

export const metadata = { title: 'Cadastros e Atribuições' }

type Search = {
  aba?: string
  tipo?: string
  unidade?: string
  segmento?: string
  turno?: string
  inativos?: string
  ordem?: string
  novo?: string
  editar?: string
}

const ABAS = [
  { key: 'mapa', label: 'Mapa' },
  { key: 'gerenciar', label: 'Gerenciar' },
] as const

export default async function CadastrosPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { tenant_id } = await requireProfile()
  const sp = await searchParams
  // Mapa é a tela principal; "tipo" na URL abre direto em Gerenciar.
  const aba = sp.aba === 'gerenciar' || (sp.aba !== 'mapa' && sp.tipo) ? 'gerenciar' : 'mapa'
  const tipo: EntityType = isEntityType(sp.tipo) ? sp.tipo : 'turmas'

  const selected = await getSelectedYear(tenant_id)
  const year = selected.year

  const [counts, units, segments, teachers, subjects] = await Promise.all([
    loadCounts(tenant_id, year),
    listActiveUnits(tenant_id),
    listActiveSegments(tenant_id),
    listActiveTeachers(tenant_id),
    listActiveSubjects(tenant_id),
  ])

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="page-title">Cadastros e Atribuições</h1>
        <p className="mt-1 text-sm text-cinza">
          Ano letivo de <b className="text-marinho">{year}</b> · {YEAR_STATUS_LABELS[selected.status].toLowerCase()}.
          O Mapa mostra tudo de uma vez e é onde se atribui professor; Gerenciar lista cada cadastro.
        </p>
      </div>
      <nav className="flex gap-1" aria-label="Subabas">
        {ABAS.map((a) => (
          <Link
            key={a.key}
            href={a.key === 'gerenciar' ? `/dashboard/cadastros?tipo=${tipo}` : '/dashboard/cadastros'}
            aria-current={aba === a.key ? 'page' : undefined}
            className={cn(
              'btn min-h-9 px-3 text-sm',
              aba === a.key ? 'bg-marinho text-white' : 'border border-areia-escura bg-white text-marinho hover:bg-areia',
            )}
          >
            {a.label}
          </Link>
        ))}
      </nav>
    </div>
  )

  if (aba === 'mapa') {
    const mapa = await loadMapa(tenant_id, year)
    return (
      <div className="space-y-6">
        {header}
        <Mapa data={mapa} year={year} years={selected.years.map((y) => y.year)} />
      </div>
    )
  }

  const [items, yearsData] = await Promise.all([
    loadItems(tenant_id, year, tipo),
    tipo === 'anos' ? loadYearsData(tenant_id) : Promise.resolve(null),
  ])

  return (
    <div className="space-y-6">
      {header}
      <Gerenciar
        tipo={tipo}
        items={items}
        counts={counts}
        year={year}
        years={selected.years.map((y) => y.year)}
        yearsCount={selected.years.length}
        units={units}
        segments={segments}
        teachers={teachers}
        subjects={subjects}
        filters={{
          unidade: sp.unidade ?? '',
          segmento: sp.segmento ?? '',
          turno: sp.turno ?? '',
          inativos: sp.inativos === '1',
          ordem: sp.ordem ?? '',
        }}
        drawer={sp.novo === '1' ? { mode: 'novo' } : sp.editar ? { mode: 'editar', id: sp.editar } : null}
      >
        {yearsData && (
          <YearsManager
            years={yearsData.years}
            classes={yearsData.classes}
            selectedYear={yearsData.selectedYear}
            embedded
          />
        )}
      </Gerenciar>
    </div>
  )
}
