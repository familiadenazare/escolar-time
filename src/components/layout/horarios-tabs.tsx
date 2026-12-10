'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CalendarDays, Clock, PencilRuler, Settings2, ShieldAlert, Wand2, type LucideIcon } from 'lucide-react'
import { useCanEdit } from '@/components/auth/can-edit'
import { cn } from '@/lib/utils'

type Tab = { label: string; href: string; icon: LucideIcon; match: RegExp; editorOnly?: boolean }

const TABS: Tab[] = [
  { label: 'Horários', href: '/dashboard/schedules', icon: CalendarDays, match: /^\/dashboard\/schedules(\/|$)/ },
  { label: 'Estúdio', href: '/dashboard/estudio', icon: PencilRuler, match: /^\/dashboard\/estudio(\/|$)/ },
  { label: 'Gerar', href: '/dashboard/generate', icon: Wand2, match: /^\/dashboard\/generate(\/|$)/, editorOnly: true },
  { label: 'Grades', href: '/dashboard/grids', icon: Clock, match: /^\/dashboard\/grids(\/|$)/ },
  { label: 'Restrições', href: '/dashboard/constraints', icon: ShieldAlert, match: /^\/dashboard\/constraints(?!\/rules)(\/|$)/ },
  { label: 'Regras', href: '/dashboard/constraints/rules', icon: Settings2, match: /^\/dashboard\/constraints\/rules(\/|$)/ },
]

/** Subabas da página Horários. Some na mesa de trabalho do Estúdio, que tem o próprio cabeçalho fixo. */
export function HorariosTabs() {
  const pathname = usePathname()
  const canEdit = useCanEdit()
  if (/^\/dashboard\/estudio\/[^/]+/.test(pathname)) return null
  const tabs = TABS.filter((t) => canEdit || !t.editorOnly)
  return (
    <nav aria-label="Seções de horários" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex w-max min-w-full gap-1 border-b border-areia-escura">
        {tabs.map((t) => {
          const active = t.match.test(pathname)
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                active ? 'border-marinho text-marinho' : 'border-transparent text-cinza hover:text-marinho'
              )}
            >
              <t.icon className="h-4 w-4" strokeWidth={1.8} />
              {t.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
