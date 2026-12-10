import { describe, expect, it } from 'vitest'
import { crumbsFor } from './breadcrumbs'

const ID = '0f3b1c2d-1111-4222-8333-444455556666'

describe('crumbsFor', () => {
  it('início não tem trilha', () => {
    expect(crumbsFor('/dashboard')).toHaveLength(1)
  })
  it('página de turma volta para a lista de turmas', () => {
    const c = crumbsFor(`/dashboard/cadastros/turmas/${ID}`)
    expect(c.map((x) => x.label)).toEqual(['Início', 'Cadastros', 'Turmas', 'Turma'])
    expect(c[2]!.href).toBe('/dashboard/cadastros?tipo=turmas')
    expect(c[3]!.href).toBe(`/dashboard/cadastros/turmas/${ID}`)
  })
  it('editar grade volta para a grade e dali para a lista', () => {
    const c = crumbsFor(`/dashboard/grids/${ID}/edit`)
    expect(c.map((x) => x.label)).toEqual(['Início', 'Grades horárias', 'Grade', 'Editar'])
    expect(c[1]!.href).toBe('/dashboard/grids')
    expect(c[2]!.href).toBe(`/dashboard/grids/${ID}`)
  })
  it('professor volta para a lista de professores em Cadastros', () => {
    const c = crumbsFor(`/dashboard/teachers/${ID}`)
    expect(c[1]).toEqual({ label: 'Professores', href: '/dashboard/cadastros?tipo=professores' })
    expect(c[2]).toEqual({ label: 'Professor', href: `/dashboard/teachers/${ID}` })
  })
  it('rascunho do Estúdio e horário concluído', () => {
    expect(crumbsFor(`/dashboard/estudio/${ID}`).map((x) => x.label)).toEqual(['Início', 'Estúdio', 'Rascunho'])
    expect(crumbsFor(`/dashboard/schedules/${ID}`).map((x) => x.label)).toEqual(['Início', 'Horários', 'Horário'])
  })
})
