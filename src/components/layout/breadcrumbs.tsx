'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowLeft, ChevronRight } from 'lucide-react'

/**
 * Trilha e "Voltar" de toda página: o caminho é deduzido do endereço. "Voltar" leva sempre
 * ao nível de cima (previsível), e cada pedaço da trilha é clicável.
 */

type Crumb = { label: string; href: string }

/** Rótulo de cada trecho do endereço como lista, e como item quando vem seguido de um id. */
const LIST: Record<string, string> = {
  cadastros: 'Cadastros',
  turmas: 'Turmas',
  segmentos: 'Segmentos',
  classes: 'Turmas',
  subjects: 'Disciplinas',
  teachers: 'Professores',
  units: 'Unidades',
  years: 'Anos letivos',
  assignments: 'Atribuições',
  montar: 'Montar horário',
  schedules: 'Horários',
  estudio: 'Estúdio',
  generate: 'Gerar horário',
  grids: 'Grades horárias',
  constraints: 'Restrições',
  rules: 'Regras',
  diaries: 'Diários',
  vinculos: 'Vínculos',
  users: 'Usuários',
  history: 'Histórico',
  new: 'Novo',
  edit: 'Editar',
}
const SINGULAR: Record<string, string> = {
  turmas: 'Turma',
  segmentos: 'Matriz do segmento',
  classes: 'Turma',
  subjects: 'Disciplina',
  teachers: 'Professor',
  units: 'Unidade',
  schedules: 'Horário',
  estudio: 'Rascunho',
  grids: 'Grade',
  constraints: 'Restrição',
  users: 'Usuário',
}

/** Listas que não são página própria: o nível de cima é outro endereço. */
const PARENT: Record<string, string> = {
  '/dashboard/cadastros/turmas': '/dashboard/cadastros?tipo=turmas',
  '/dashboard/cadastros/segmentos': '/dashboard/cadastros?tipo=segmentos',
  '/dashboard/teachers': '/dashboard/cadastros?tipo=professores',
  '/dashboard/classes': '/dashboard/cadastros?tipo=turmas',
  '/dashboard/subjects': '/dashboard/cadastros?tipo=disciplinas',
  '/dashboard/units': '/dashboard/cadastros?tipo=unidades',
  '/dashboard/years': '/dashboard/cadastros?tipo=anos',
  '/dashboard/assignments': '/dashboard/cadastros',
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function crumbsFor(pathname: string): Crumb[] {
  const parts = pathname.split('/').filter(Boolean)
  if (parts[0] !== 'dashboard') return []
  const crumbs: Crumb[] = [{ label: 'Início', href: '/dashboard' }]
  let href = '/dashboard'
  let lastList = ''
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i]!
    href += `/${seg}`
    if (UUID.test(seg)) {
      crumbs.push({ label: SINGULAR[lastList] ?? 'Item', href })
      continue
    }
    lastList = seg
    const target = PARENT[href] ?? href
    // Mesmo destino do degrau anterior (ex.: cadastros › turmas): não repete.
    if (target === crumbs[crumbs.length - 1]!.href) continue
    crumbs.push({ label: LIST[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1), href: target })
  }
  return crumbs
}

export function Breadcrumbs() {
  const pathname = usePathname()
  const crumbs = crumbsFor(pathname)
  if (crumbs.length <= 1) return null
  const back = crumbs[crumbs.length - 2]!
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Link href={back.href} className="inline-flex items-center gap-1 rounded-lg border border-areia-escura bg-white px-2.5 py-1 font-medium text-marinho hover:bg-areia">
        <ArrowLeft className="h-4 w-4" /> Voltar{back.label !== 'Início' ? ` para ${back.label}` : ''}
      </Link>
      <nav aria-label="Trilha" className="hidden items-center gap-1 text-xs text-cinza sm:flex">
        {crumbs.map((c, i) => (
          <span key={c.href + i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3 w-3" />}
            {i === crumbs.length - 1 ? <b className="text-marinho">{c.label}</b> : <Link href={c.href} className="hover:underline">{c.label}</Link>}
          </span>
        ))}
      </nav>
    </div>
  )
}
