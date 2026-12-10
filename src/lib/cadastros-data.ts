/**
 * Dados da tela Cadastros › Gerenciar: um item por registro, no mesmo formato
 * para todos os tipos, para a lista em cards/lista filtrar e ordenar sem saber
 * de qual tabela veio. Só para o servidor.
 */
import { db } from '@/lib/db'

// Na ordem do trabalho: cada cadastro depende dos anteriores.
export const ENTITY_TYPES = ['anos', 'unidades', 'segmentos', 'disciplinas', 'professores', 'turmas', 'grades', 'atribuicoes'] as const
export type EntityType = (typeof ENTITY_TYPES)[number]

export function isEntityType(v: string | undefined): v is EntityType {
  return !!v && (ENTITY_TYPES as readonly string[]).includes(v)
}

export type Item = {
  id: string
  name: string
  code: string | null
  color: string | null
  active: boolean
  created_at: string
  /** Ordem manual (segmentos). */
  sort_order?: number
  /** Linha abaixo do nome no card. */
  sub: string
  /** Etiquetas pequenas (siglas de segmento, unidade…). */
  tags: string[]
  /** Etiquetas coloridas (disciplinas do professor, professores da disciplina, disciplina · professor). */
  chips?: { label: string; color: string | null; warn?: boolean }[]
  /** Sem ativar/desativar (ex.: atribuições, turma ainda sem grade). */
  noToggle?: boolean
  /** Pendência a destacar (ex.: "1 disciplina sem professor"). */
  warn: string | null
  /** Página própria (ficha do professor). */
  href?: string
  /** Para os filtros. */
  unit_ids: string[]
  segment_ids: string[]
  shift: string | null
  /** Colunas da visão em lista. */
  cols: Record<string, string | number>
  /** Campos crus para preencher o formulário de edição. */
  raw: Record<string, unknown>
}

export type Counts = Record<Exclude<EntityType, 'anos'>, { total: number; inactive: number }>

const SHIFT: Record<string, string> = { MORNING: 'Matutino', AFTERNOON: 'Vespertino', EVENING: 'Noturno' }

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

export async function loadCounts(tenantId: string, year: number): Promise<Counts> {
  const row = await db.one<Record<string, number>>(
    `SELECT
       (SELECT count(*) FROM school_units WHERE tenant_id = $1)::int AS unidades,
       (SELECT count(*) FROM school_units WHERE tenant_id = $1 AND NOT active)::int AS unidades_i,
       (SELECT count(*) FROM segments WHERE tenant_id = $1)::int AS segmentos,
       (SELECT count(*) FROM segments WHERE tenant_id = $1 AND NOT active)::int AS segmentos_i,
       (SELECT count(*) FROM class_groups WHERE tenant_id = $1 AND year = $2)::int AS turmas,
       (SELECT count(*) FROM class_groups WHERE tenant_id = $1 AND year = $2 AND NOT active)::int AS turmas_i,
       (SELECT count(*) FROM subjects WHERE tenant_id = $1)::int AS disciplinas,
       (SELECT count(*) FROM subjects WHERE tenant_id = $1 AND NOT active)::int AS disciplinas_i,
       (SELECT count(*) FROM teachers WHERE tenant_id = $1)::int AS professores,
       (SELECT count(*) FROM teachers WHERE tenant_id = $1 AND NOT active)::int AS professores_i,
       (SELECT count(*) FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
         WHERE g.tenant_id = $1 AND cg.year = $2 AND cg.active)::int AS grades,
       (SELECT count(*) FROM time_grids g JOIN class_groups cg ON cg.id = g.class_group_id
         WHERE g.tenant_id = $1 AND cg.year = $2 AND cg.active AND NOT g.active)::int AS grades_i,
       (SELECT count(*) FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
         WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active)::int AS atribuicoes,
       (SELECT count(*) FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
         WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active
           AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_subject_id = cs.id))::int AS atribuicoes_i`,
    [tenantId, year],
  )
  const r = row ?? {}
  const c = (k: string) => ({ total: r[k] ?? 0, inactive: r[`${k}_i`] ?? 0 })
  return {
    unidades: c('unidades'),
    segmentos: c('segmentos'),
    turmas: c('turmas'),
    disciplinas: c('disciplinas'),
    professores: c('professores'),
    grades: c('grades'),
    /** total = disciplinas nas turmas; inactive = sem professor. */
    atribuicoes: c('atribuicoes'),
  }
}

export async function loadItems(tenantId: string, year: number, type: EntityType): Promise<Item[]> {
  switch (type) {
    case 'unidades':
      return (
        await db.query<{
          id: string
          name: string
          code: string
          address: string | null
          active: boolean
          created_at: string
          classes: number
          segment_codes: string[]
          segment_ids: string[]
        }>(
          `SELECT su.id, su.name, su.code, su.address, su.active, su.created_at,
                  (SELECT count(*) FROM class_groups cg WHERE cg.school_unit_id = su.id AND cg.year = $2 AND cg.active)::int AS classes,
                  coalesce((SELECT json_agg(DISTINCT s.code) FROM class_groups cg JOIN segments s ON s.id = cg.segment_id
                             WHERE cg.school_unit_id = su.id AND cg.year = $2), '[]') AS segment_codes,
                  coalesce((SELECT json_agg(DISTINCT s.id) FROM class_groups cg JOIN segments s ON s.id = cg.segment_id
                             WHERE cg.school_unit_id = su.id AND cg.year = $2), '[]') AS segment_ids
             FROM school_units su WHERE su.tenant_id = $1 ORDER BY su.name`,
          [tenantId, year],
        )
      ).map((u) => ({
        id: u.id,
        name: u.name,
        code: u.code,
        color: '#048BA8',
        active: u.active,
        created_at: u.created_at,
        sub: `${plural(u.classes, 'turma', 'turmas')} em ${year}${u.address ? ` · ${u.address}` : ''}`,
        tags: u.segment_codes,
        warn: null,
        unit_ids: [u.id],
        segment_ids: u.segment_ids,
        shift: null,
        cols: { Código: u.code, Turmas: u.classes, Endereço: u.address ?? '—' },
        raw: { id: u.id, name: u.name, code: u.code, address: u.address, active: u.active },
      }))

    case 'segmentos':
      return (
        await db.query<{
          id: string
          name: string
          code: string
          color: string
          sort_order: number
          active: boolean
          created_at: string
          classes: number
          unit_codes: string[]
          unit_ids: string[]
        }>(
          `SELECT s.id, s.name, s.code, s.color, s.sort_order, s.active, s.created_at,
                  (SELECT count(*) FROM class_groups cg WHERE cg.segment_id = s.id AND cg.year = $2 AND cg.active)::int AS classes,
                  coalesce((SELECT json_agg(DISTINCT su.code) FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
                             WHERE cg.segment_id = s.id AND cg.year = $2), '[]') AS unit_codes,
                  coalesce((SELECT json_agg(DISTINCT su.id) FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
                             WHERE cg.segment_id = s.id AND cg.year = $2), '[]') AS unit_ids
             FROM segments s WHERE s.tenant_id = $1 ORDER BY s.sort_order, s.name`,
          [tenantId, year],
        )
      ).map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        color: s.color,
        active: s.active,
        created_at: s.created_at,
        sort_order: s.sort_order,
        sub: `${plural(s.classes, 'turma', 'turmas')} em ${year}`,
        tags: s.unit_codes,
        warn: null,
        unit_ids: s.unit_ids,
        segment_ids: [s.id],
        shift: null,
        cols: { Sigla: s.code, Ordem: s.sort_order, Turmas: s.classes },
        href: `/dashboard/cadastros/segmentos/${s.id}`,
        raw: { id: s.id, name: s.name, code: s.code, color: s.color, sort_order: s.sort_order },
      }))

    case 'turmas':
      return (
        await db.query<{
          id: string
          name: string
          shift: string | null
          active: boolean
          created_at: string
          school_unit_id: string
          unit_name: string
          unit_code: string
          segment_id: string | null
          segment_name: string | null
          segment_code: string | null
          segment_color: string | null
          homeroom_teacher_id: string | null
          regente: string | null
          subjects: number
          weekly: number
          pending: number
          has_grid: boolean
        }>(
          `SELECT cg.id, cg.name, cg.shift, cg.active, cg.created_at, cg.school_unit_id,
                  su.name AS unit_name, su.code AS unit_code,
                  cg.segment_id, s.name AS segment_name, s.code AS segment_code, s.color AS segment_color,
                  cg.homeroom_teacher_id, t.name AS regente,
                  (SELECT count(*) FROM class_subjects cs WHERE cs.class_group_id = cg.id)::int AS subjects,
                  coalesce((SELECT sum(cs.weekly_lessons) FROM class_subjects cs WHERE cs.class_group_id = cg.id), 0)::int AS weekly,
                  (SELECT count(*) FROM class_subjects cs WHERE cs.class_group_id = cg.id
                     AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_subject_id = cs.id))::int AS pending,
                  EXISTS (SELECT 1 FROM time_grids g WHERE g.class_group_id = cg.id AND g.active) AS has_grid
             FROM class_groups cg
             JOIN school_units su ON su.id = cg.school_unit_id
             LEFT JOIN segments s ON s.id = cg.segment_id
             LEFT JOIN teachers t ON t.id = cg.homeroom_teacher_id
            WHERE cg.tenant_id = $1 AND cg.year = $2
            ORDER BY su.name, s.sort_order NULLS LAST, cg.name`,
          [tenantId, year],
        )
      ).map((c) => {
        const warns: string[] = []
        if (!c.segment_id) warns.push('sem segmento')
        if (c.pending > 0) warns.push(`${plural(c.pending, 'disciplina', 'disciplinas')} sem professor`)
        if (c.subjects === 0) warns.push('sem disciplinas')
        if (!c.has_grid) warns.push('sem grade horária')
        return {
          id: c.id,
          name: c.name,
          code: null,
          color: c.segment_color ?? '#5D6678',
          active: c.active,
          created_at: c.created_at,
          sub: `${c.unit_name} · ${c.shift ? SHIFT[c.shift] ?? c.shift : 'sem turno'}${c.regente ? ` · regente ${c.regente}` : ''}`,
          tags: [c.segment_code ?? 'sem segmento', `${c.weekly} aulas/sem`],
          warn: warns.length ? warns.join(' · ') : null,
          unit_ids: [c.school_unit_id],
          segment_ids: c.segment_id ? [c.segment_id] : [],
          href: `/dashboard/cadastros/turmas/${c.id}`,
          shift: c.shift,
          cols: {
            Unidade: c.unit_code,
            Segmento: c.segment_name ?? '—',
            Turno: c.shift ? SHIFT[c.shift] ?? c.shift : '—',
            Regente: c.regente ?? '—',
            'Aulas/sem': c.weekly,
            Pendências: c.pending,
          },
          raw: {
            id: c.id,
            name: c.name,
            shift: c.shift,
            year,
            active: c.active,
            school_unit_id: c.school_unit_id,
            segment_id: c.segment_id,
            homeroom_teacher_id: c.homeroom_teacher_id,
          },
        }
      })

    case 'disciplinas':
      return (
        await db.query<{
          id: string
          name: string
          code: string
          color: string
          active: boolean
          created_at: string
          classes: number
          teachers: number
          pending: number
          segment_codes: string[]
          segment_ids: string[]
          unit_ids: string[]
          linked: { id: string; name: string }[]
          class_list: { id: string; name: string; weekly: number; teacher: string | null }[]
        }>(
          `SELECT s.id, s.name, s.code, s.color, s.active, s.created_at,
                  coalesce((SELECT json_agg(json_build_object('id', t.id, 'name', t.name) ORDER BY t.name)
                              FROM teacher_subjects ts JOIN teachers t ON t.id = ts.teacher_id
                             WHERE ts.subject_id = s.id AND t.active), '[]') AS linked,
                  coalesce((SELECT json_agg(json_build_object('id', cg.id, 'name', cg.name, 'weekly', cs.weekly_lessons, 'teacher', t.name) ORDER BY cg.name)
                              FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
                              LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
                              LEFT JOIN teachers t ON t.id = ta.teacher_id
                             WHERE cs.subject_id = s.id AND cg.year = $2 AND cg.active), '[]') AS class_list,
                  (SELECT count(*) FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
                    WHERE cs.subject_id = s.id AND cg.year = $2 AND cg.active)::int AS classes,
                  (SELECT count(DISTINCT ta.teacher_id) FROM class_subjects cs
                     JOIN class_groups cg ON cg.id = cs.class_group_id
                     JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
                    WHERE cs.subject_id = s.id AND cg.year = $2 AND cg.active)::int AS teachers,
                  (SELECT count(*) FROM class_subjects cs JOIN class_groups cg ON cg.id = cs.class_group_id
                    WHERE cs.subject_id = s.id AND cg.year = $2 AND cg.active
                      AND NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_subject_id = cs.id))::int AS pending,
                  coalesce((SELECT json_agg(DISTINCT sg.code) FROM class_subjects cs
                             JOIN class_groups cg ON cg.id = cs.class_group_id JOIN segments sg ON sg.id = cg.segment_id
                            WHERE cs.subject_id = s.id AND cg.year = $2), '[]') AS segment_codes,
                  coalesce((SELECT json_agg(DISTINCT cg.segment_id) FROM class_subjects cs
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                            WHERE cs.subject_id = s.id AND cg.year = $2 AND cg.segment_id IS NOT NULL), '[]') AS segment_ids,
                  coalesce((SELECT json_agg(DISTINCT cg.school_unit_id) FROM class_subjects cs
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                            WHERE cs.subject_id = s.id AND cg.year = $2), '[]') AS unit_ids
             FROM subjects s WHERE s.tenant_id = $1 ORDER BY s.name`,
          [tenantId, year],
        )
      ).map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        color: s.color,
        active: s.active,
        created_at: s.created_at,
        sub: `${plural(s.classes, 'turma', 'turmas')} em ${year}${s.segment_codes.length ? ` · ${s.segment_codes.join(' ')}` : ''}`,
        tags: [],
        chips: s.linked.length
          ? s.linked.map((t) => ({ label: t.name, color: s.color }))
          : [{ label: 'nenhum professor vinculado', color: null, warn: true }],
        warn: s.pending > 0 ? `${plural(s.pending, 'turma', 'turmas')} sem professor` : null,
        unit_ids: s.unit_ids,
        segment_ids: s.segment_ids,
        shift: null,
        cols: { Código: s.code, Turmas: s.classes, Professores: s.teachers, Pendências: s.pending },
        raw: { id: s.id, name: s.name, code: s.code, color: s.color, active: s.active, linked: s.linked, class_list: s.class_list },
      }))

    case 'professores':
      return (
        await db.query<{
          id: string
          name: string
          email: string | null
          phone: string | null
          active: boolean
          created_at: string
          lessons: number
          classes: number
          homerooms: number
          subject_names: string[]
          subject_chips: { name: string; color: string | null }[]
          subject_ids: string[]
          max_weekly_lessons: number | null
          segment_ids: string[]
          unit_ids: string[]
          unit_codes: string[]
        }>(
          `SELECT t.id, t.name, t.email, t.phone, t.active, t.created_at, t.max_weekly_lessons,
                  coalesce((SELECT json_agg(ts.subject_id) FROM teacher_subjects ts WHERE ts.teacher_id = t.id), '[]') AS subject_ids,
                  coalesce((SELECT sum(cs.weekly_lessons) FROM teaching_assignments ta
                             JOIN class_subjects cs ON cs.id = ta.class_subject_id
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                            WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.active), 0)::int AS lessons,
                  (SELECT count(DISTINCT cg.id) FROM teaching_assignments ta
                     JOIN class_subjects cs ON cs.id = ta.class_subject_id
                     JOIN class_groups cg ON cg.id = cs.class_group_id
                    WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.active)::int AS classes,
                  (SELECT count(*) FROM class_groups cg WHERE cg.homeroom_teacher_id = t.id AND cg.year = $2 AND cg.active)::int AS homerooms,
                  coalesce((SELECT json_agg(s.name ORDER BY s.name) FROM teacher_subjects ts
                             JOIN subjects s ON s.id = ts.subject_id
                            WHERE ts.teacher_id = t.id), '[]') AS subject_names,
                  coalesce((SELECT json_agg(json_build_object('name', s.name, 'color', s.color) ORDER BY s.name) FROM teacher_subjects ts
                             JOIN subjects s ON s.id = ts.subject_id
                            WHERE ts.teacher_id = t.id), '[]') AS subject_chips,
                  coalesce((SELECT json_agg(DISTINCT cg.segment_id) FROM teaching_assignments ta
                             JOIN class_subjects cs ON cs.id = ta.class_subject_id
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                            WHERE ta.teacher_id = t.id AND cg.year = $2 AND cg.segment_id IS NOT NULL), '[]') AS segment_ids,
                  coalesce((SELECT json_agg(DISTINCT cg.school_unit_id) FROM teaching_assignments ta
                             JOIN class_subjects cs ON cs.id = ta.class_subject_id
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                            WHERE ta.teacher_id = t.id AND cg.year = $2), '[]') AS unit_ids,
                  coalesce((SELECT json_agg(DISTINCT su.code) FROM teaching_assignments ta
                             JOIN class_subjects cs ON cs.id = ta.class_subject_id
                             JOIN class_groups cg ON cg.id = cs.class_group_id
                             JOIN school_units su ON su.id = cg.school_unit_id
                            WHERE ta.teacher_id = t.id AND cg.year = $2), '[]') AS unit_codes
             FROM teachers t WHERE t.tenant_id = $1 ORDER BY t.name`,
          [tenantId, year],
        )
      ).map((t) => ({
        id: t.id,
        name: t.name,
        code: null,
        color: null,
        active: t.active,
        created_at: t.created_at,
        sub:
          t.lessons > 0
            ? `${t.lessons} aulas/sem · ${plural(t.classes, 'turma', 'turmas')}${t.homerooms ? ` · regente de ${t.homerooms}` : ''}`
            : t.homerooms
              ? `regente de ${plural(t.homerooms, 'turma', 'turmas')}`
              : `sem aulas em ${year}`,
        tags: t.unit_codes,
        chips: t.subject_chips.map((x) => ({ label: x.name, color: x.color })),
        warn: t.active && t.subject_ids.length === 0 ? 'sem disciplina vinculada' : t.active && t.lessons === 0 && t.homerooms === 0 ? `sem atribuição em ${year}` : null,
        href: `/dashboard/teachers/${t.id}`,
        unit_ids: t.unit_ids,
        segment_ids: t.segment_ids,
        shift: null,
        cols: {
          'Aulas/sem': t.lessons,
          Turmas: t.classes,
          Disciplinas: t.subject_names.join(', ') || '—',
          Unidades: t.unit_codes.join(', ') || '—',
        },
        raw: { id: t.id, name: t.name, active: t.active, subject_ids: t.subject_ids, max_weekly_lessons: t.max_weekly_lessons },
      }))

    case 'grades': {
      const rows = await db.query<{
        class_id: string
        class_name: string
        class_active: boolean
        unit_id: string
        unit_name: string
        segment_id: string | null
        segment_color: string | null
        grid_id: string | null
        grid_name: string | null
        vigencia: string | null
        active: boolean | null
        created_at: string | null
        days: number[] | null
        lessons: number | null
        routines: number | null
      }>(
        `SELECT cg.id AS class_id, cg.name AS class_name, cg.active AS class_active, su.id AS unit_id, su.name AS unit_name,
                cg.segment_id, sg.color AS segment_color,
                g.id AS grid_id, g.name AS grid_name, g.vigencia, g.active, g.created_at, g.days_of_week AS days,
                (SELECT count(*) FROM time_slots s WHERE s.time_grid_id = g.id AND s.type = 'LESSON')::int AS lessons,
                (SELECT count(*) FROM time_slots s WHERE s.time_grid_id = g.id AND s.type = 'ROUTINE')::int AS routines
           FROM class_groups cg
           JOIN school_units su ON su.id = cg.school_unit_id
           LEFT JOIN segments sg ON sg.id = cg.segment_id
           LEFT JOIN time_grids g ON g.class_group_id = cg.id
          WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active
          ORDER BY su.name, cg.name, g.vigencia DESC NULLS LAST`,
        [tenantId, year],
      )
      const DAY = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
      return rows.map((r) =>
        r.grid_id
          ? {
              id: r.grid_id,
              name: r.class_name,
              code: r.vigencia,
              color: r.segment_color ?? '#5D6678',
              active: !!r.active,
              created_at: r.created_at ?? '',
              sub: `${r.grid_name} · ${(r.days ?? []).map((d) => DAY[d]).join(', ')}`,
              tags: [`${r.lessons ?? 0} aulas/sem`, ...(r.routines ? [`${r.routines} rotina(s)`] : [])],
              warn: null,
              href: `/dashboard/grids/${r.grid_id}/edit`,
              unit_ids: [r.unit_id],
              segment_ids: r.segment_id ? [r.segment_id] : [],
              shift: null,
              cols: { Turma: r.class_name, Vigência: r.vigencia ?? '—', 'Aulas/sem': r.lessons ?? 0, Unidade: r.unit_name },
              raw: { id: r.grid_id },
            }
          : {
              // Turma ainda sem grade: o card leva direto para criar a dela.
              id: `nova:${r.class_id}`,
              name: r.class_name,
              code: null,
              color: r.segment_color ?? '#5D6678',
              active: true,
              created_at: '',
              sub: r.unit_name,
              tags: [],
              warn: 'sem grade horária · clique para criar',
              href: `/dashboard/grids/new?turma=${r.class_id}`,
              noToggle: true,
              unit_ids: [r.unit_id],
              segment_ids: r.segment_id ? [r.segment_id] : [],
              shift: null,
              cols: { Turma: r.class_name, Vigência: '—', 'Aulas/sem': 0, Unidade: r.unit_name },
              raw: {},
            },
      )
    }

    case 'atribuicoes':
      return (
        await db.query<{
          id: string
          name: string
          active: boolean
          created_at: string
          unit_id: string
          unit_name: string
          segment_id: string | null
          segment_color: string | null
          subjects: { name: string; color: string | null; weekly: number; teacher: string | null }[]
        }>(
          `SELECT cg.id, cg.name, cg.active, cg.created_at, su.id AS unit_id, su.name AS unit_name,
                  cg.segment_id, sg.color AS segment_color,
                  coalesce((SELECT json_agg(json_build_object('name', s.name, 'color', s.color, 'weekly', cs.weekly_lessons, 'teacher', t.name) ORDER BY s.name)
                              FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id
                              LEFT JOIN teaching_assignments ta ON ta.class_subject_id = cs.id
                              LEFT JOIN teachers t ON t.id = ta.teacher_id
                             WHERE cs.class_group_id = cg.id), '[]') AS subjects
             FROM class_groups cg
             JOIN school_units su ON su.id = cg.school_unit_id
             LEFT JOIN segments sg ON sg.id = cg.segment_id
            WHERE cg.tenant_id = $1 AND cg.year = $2 AND cg.active
            ORDER BY su.name, cg.name`,
          [tenantId, year],
        )
      ).map((c) => {
        const missing = c.subjects.filter((x) => !x.teacher).length
        const weekly = c.subjects.reduce((n, x) => n + x.weekly, 0)
        return {
          id: c.id,
          name: c.name,
          code: null,
          color: c.segment_color ?? '#5D6678',
          active: c.active,
          created_at: c.created_at,
          sub: `${c.unit_name} · ${plural(c.subjects.length, 'disciplina', 'disciplinas')} · ${weekly} aulas/sem`,
          tags: [],
          chips: c.subjects.map((x) => ({ label: `${x.name} · ${x.teacher ?? 'sem professor'}`, color: x.color, warn: !x.teacher })),
          warn: c.subjects.length === 0 ? 'nenhuma disciplina' : missing > 0 ? `${plural(missing, 'disciplina', 'disciplinas')} sem professor` : null,
          href: `/dashboard/cadastros/turmas/${c.id}#disciplinas`,
          noToggle: true,
          unit_ids: [c.unit_id],
          segment_ids: c.segment_id ? [c.segment_id] : [],
          shift: null,
          cols: { Disciplinas: c.subjects.length, 'Aulas/sem': weekly, 'Sem professor': missing, Unidade: c.unit_name },
          raw: {},
        }
      })

    case 'anos':
      return []
  }
}
