'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  Building2,
  Users,
  BookOpen,
  GraduationCap,
  Link2,
  Clock,
  ShieldAlert,
  Settings2,
  Wand2,
  CalendarDays,
  CalendarRange,
  LogOut,
  UserCog,
  History,
  NotebookPen,
  MoreHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react'

import { ROLE_LABELS, type RoleKey } from '@/lib/auth/roles'
import type { AcademicYear } from '@/lib/academic-year-shared'
import { YearSwitcher } from '@/components/layout/year-switcher'
import { cn } from '@/lib/utils'

type NavItem = { label: string; href: string; icon: LucideIcon; editorOnly?: boolean }
type NavGroup = { title: string | null; items: NavItem[]; adminOnly?: boolean }

// Mesmo desenho do menu da Preceptoria; as entradas ficam agrupadas por assunto.
const NAV_GROUPS: NavGroup[] = [
  { title: null, items: [{ label: 'Visão geral', href: '/dashboard', icon: LayoutDashboard }] },
  {
    title: 'Cadastros',
    items: [
      { label: 'Anos letivos', href: '/dashboard/years', icon: CalendarRange },
      { label: 'Unidades', href: '/dashboard/units', icon: Building2 },
      { label: 'Turmas', href: '/dashboard/classes', icon: Users },
      { label: 'Disciplinas', href: '/dashboard/subjects', icon: BookOpen },
      { label: 'Professores', href: '/dashboard/teachers', icon: GraduationCap },
      { label: 'Atribuições', href: '/dashboard/assignments', icon: Link2 },
    ],
  },
  {
    title: 'Horários',
    items: [
      { label: 'Grades horárias', href: '/dashboard/grids', icon: Clock },
      { label: 'Restrições', href: '/dashboard/constraints', icon: ShieldAlert },
      { label: 'Regras globais', href: '/dashboard/constraints/rules', icon: Settings2 },
      { label: 'Gerar horário', href: '/dashboard/generate', icon: Wand2, editorOnly: true },
      { label: 'Horários gerados', href: '/dashboard/schedules', icon: CalendarDays },
    ],
  },
  {
    title: 'Diários',
    items: [{ label: 'Verificação de diários', href: '/dashboard/diaries', icon: NotebookPen }],
  },
  {
    title: 'Administração',
    adminOnly: true,
    items: [
      { label: 'Usuários', href: '/dashboard/users', icon: UserCog },
      { label: 'Histórico', href: '/dashboard/history', icon: History },
    ],
  },
]

/** Barra inferior do celular (como na Preceptoria): quatro abas fixas e o resto em "Mais". */
const MOBILE_FIXED: { label: string; href: string; icon: LucideIcon }[] = [
  { label: 'Início', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Turmas', href: '/dashboard/classes', icon: Users },
  { label: 'Horários', href: '/dashboard/schedules', icon: CalendarDays },
  { label: 'Diários', href: '/dashboard/diaries', icon: NotebookPen },
]

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase() || '?'
}

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard'
  if (href === '/dashboard/constraints') {
    return (
      pathname === '/dashboard/constraints' ||
      (pathname.startsWith('/dashboard/constraints/') && !pathname.startsWith('/dashboard/constraints/rules'))
    )
  }
  return pathname.startsWith(href)
}

interface SidebarProps {
  userName: string
  userEmail: string
  role: RoleKey
  isAdmin: boolean
  canEdit: boolean
  academicYear: number
  academicYears: AcademicYear[]
}

export function Sidebar({ userName, userEmail, role, isAdmin, canEdit, academicYear, academicYears }: SidebarProps) {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const [openedAt, setOpenedAt] = useState(pathname)
  // Fecha o "Mais" quando a página muda.
  if (moreOpen && openedAt !== pathname) setMoreOpen(false)

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  const groups = NAV_GROUPS.filter((g) => !g.adminOnly || isAdmin)
    .map((g) => ({ ...g, items: g.items.filter((i) => canEdit || !i.editorOnly) }))
    .filter((g) => g.items.length > 0)

  const roleLabel = canEdit ? ROLE_LABELS[role] : 'Somente consulta'

  function signOut() {
    window.location.href = '/auth/signout'
  }

  return (
    <>
      {/* Computador: coluna azul-marinho fixa */}
      <aside className="hidden flex-col gap-1 bg-marinho px-4 py-5 text-white md:sticky md:top-0 md:flex md:h-screen md:w-[264px] md:shrink-0 md:self-start md:overflow-y-auto">
        <Link href="/dashboard" className="mb-4 flex items-center gap-3 rounded-lg px-1 py-1 text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/brasao-cafn.svg" alt="" className="h-[58px] w-[46px] object-contain" />
          <div>
            <div className="leading-tight font-semibold">Pedagógico</div>
            <div className="mt-1 text-xs text-dourado-claro">Colégio Arquidiocesano</div>
          </div>
        </Link>

        <YearSwitcher year={academicYear} years={academicYears} variant="dark" />

        <nav aria-label="Navegação principal" className="mt-2 flex flex-col gap-0.5">
          {groups.map((group) => (
            <div key={group.title ?? 'inicio'} className="flex flex-col gap-0.5">
              {group.title && (
                <p className="px-3 pt-4 pb-1 text-[10.5px] font-semibold tracking-[0.14em] text-dourado-claro/80 uppercase">
                  {group.title}
                </p>
              )}
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = isActive(pathname, href)
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm',
                      active
                        ? 'border-l-2 border-dourado bg-white/12 font-semibold text-white'
                        : 'text-white/80 hover:bg-white/8 hover:text-white',
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.7} />
                    {label}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto flex items-center gap-2 border-t border-marinho-claro pt-4" title={userEmail}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-dourado text-sm font-semibold text-marinho-escuro">
            {initials(userName)}
          </span>
          <div className="min-w-0 text-xs">
            <div className="truncate font-semibold">{userName}</div>
            <div className="text-dourado-claro">{roleLabel}</div>
            <button className="cursor-pointer underline" onClick={signOut}>
              Sair
            </button>
          </div>
        </div>
      </aside>

      {/* Celular: barra branca no topo */}
      <header
        className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-areia-escura bg-white px-4 pb-2.5 text-marinho md:hidden"
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 0.625rem)' }}
      >
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/brasao-cafn.svg" alt="" className="h-[44px] w-9 object-contain" />
          Pedagógico <span className="font-normal text-cinza">· CAFN</span>
        </Link>
        <YearSwitcher year={academicYear} years={academicYears} variant="light" />
      </header>

      {/* Celular: barra inferior */}
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-areia-escura bg-white/95 py-1.5 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {MOBILE_FIXED.map(({ label, href, icon: Icon }) => {
          const active = isActive(pathname, href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-w-14 flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[10px]',
                active ? 'font-bold text-marinho' : 'text-cinza',
              )}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
              <span>{label}</span>
            </Link>
          )
        })}
        <button
          className="flex min-w-14 cursor-pointer flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] text-cinza"
          onClick={() => {
            setOpenedAt(pathname)
            setMoreOpen(true)
          }}
        >
          <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.7} />
          <span>Mais</span>
        </button>
      </nav>

      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-marinho-escuro/45 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mais"
            className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border border-areia-escura bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-marinho">Mais</h2>
              <button className="btn-ghost px-2 py-1" onClick={() => setMoreOpen(false)} aria-label="Fechar">
                <X className="h-4 w-4" />
              </button>
            </div>
            {groups.map((group) => (
              <div key={group.title ?? 'inicio'} className="mb-3">
                {group.title && <p className="section-title mb-2">{group.title}</p>}
                <div className="grid grid-cols-3 gap-2">
                  {group.items.map(({ label, href, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className={cn(
                        'card flex flex-col items-center gap-1 py-3 text-center text-xs text-marinho',
                        isActive(pathname, href) && 'border-marinho font-semibold',
                      )}
                    >
                      <Icon className="h-6 w-6" strokeWidth={1.7} />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-areia-escura pt-4">
              <div className="min-w-0 text-xs">
                <div className="truncate font-semibold text-marinho">{userName}</div>
                <div className="text-cinza">{roleLabel}</div>
              </div>
              <button className="btn-ghost min-h-9 px-3 text-xs" onClick={signOut}>
                <LogOut className="h-4 w-4" /> Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
