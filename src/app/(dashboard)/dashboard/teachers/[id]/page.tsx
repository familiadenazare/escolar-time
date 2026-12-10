import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getEditorProfile, requireProfile } from '@/lib/auth/session'
import { getSelectedYear } from '@/lib/academic-year'
import {
  AlarmCheck,
  AlarmClock,
  AlignJustify,
  ArrowLeftRight,
  Ban,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarX,
  Clock,
  GripVertical,
  Hash,
  Layers,
  Pencil,
  Plus,
  Settings,
  ShieldAlert,
  UserCircle,
} from 'lucide-react'
import { db } from '@/lib/db'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// ─── Constraint meta ──────────────────────────────────────────────────────────

const CONSTRAINT_META: Record<string, { label: string; icon: React.ElementType; iconColor: string }> = {
  UNAVAILABLE_SLOT:       { label: 'Indisponível em Slot',    icon: Ban,            iconColor: 'text-red-500' },
  UNAVAILABLE_PERIOD:     { label: 'Indisponível no Período', icon: Clock,          iconColor: 'text-red-400' },
  MUST_START_AFTER:       { label: 'Começa a Partir de',      icon: AlarmClock,     iconColor: 'text-amber-500' },
  MUST_END_BEFORE:        { label: 'Termina Até',             icon: AlarmCheck,     iconColor: 'text-amber-500' },
  MAX_CONSECUTIVE:        { label: 'Máx. Consecutivas',       icon: Layers,         iconColor: 'text-navy' },
  MIN_GAP_BETWEEN_UNITS:  { label: 'Gap entre Unidades',      icon: ArrowLeftRight, iconColor: 'text-navy' },
  PREFER_SINGLE_UNIT_DAY: { label: 'Uma Unidade por Dia',     icon: Building2,      iconColor: 'text-teal' },
  MAX_LESSONS_PER_DAY:    { label: 'Máx. Aulas por Dia',      icon: Hash,           iconColor: 'text-navy' },
  NO_IDLE_GAPS:           { label: 'Sem Janelas Livres',      icon: AlignJustify,   iconColor: 'text-slate' },
  PREFER_CONSECUTIVE:     { label: 'Preferir Consecutivas',   icon: GripVertical,   iconColor: 'text-teal' },
  FIXED_DAY:              { label: 'Dia Fixo',                icon: CalendarCheck,  iconColor: 'text-emerald-600' },
  AVOID_DAY:              { label: 'Evitar Dia',              icon: CalendarX,      iconColor: 'text-red-400' },
  CUSTOM:                 { label: 'Regra Customizada',       icon: Settings,       iconColor: 'text-slate' },
}

const DAY_LABELS: Record<number, string> = {
  1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb',
}

export default async function TeacherProfilePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { tenant_id } = await requireProfile()
  const canEdit = !!(await getEditorProfile())

  type Constraint = {
    id: string
    type: string
    priority: string | null
    days_of_week: number[] | null
    description: string | null
    active: boolean
    value: unknown
    time_from: string | null
    time_to: string | null
    slot_order: number | null
    min_gap_slots: number | null
  }
  type Load = { class_subject_id: string; class_group_id: string; class_name: string; unit_name: string; subject_name: string; subject_color: string | null; weekly: number; year: number; homeroom: boolean }
  const { year } = await getSelectedYear(tenant_id)
  const [teacher, load, constraints, linkedSubjects] = await Promise.all([
    db.one<{ id: string; name: string; active: boolean; max_weekly_lessons: number | null }>(
      'SELECT id, name, active, max_weekly_lessons FROM teachers WHERE id = $1 AND tenant_id = $2',
      [id, tenant_id],
    ),
    db.query<Load>(
      `SELECT cs.id AS class_subject_id, cg.id AS class_group_id, cg.name AS class_name, su.name AS unit_name,
              s.name AS subject_name, s.color AS subject_color, cs.weekly_lessons AS weekly, cg.year, false AS homeroom
         FROM teaching_assignments ta
         JOIN class_subjects cs ON cs.id = ta.class_subject_id
         JOIN class_groups cg ON cg.id = cs.class_group_id
         JOIN school_units su ON su.id = cg.school_unit_id
         JOIN subjects s ON s.id = cs.subject_id
        WHERE ta.teacher_id = $1 AND cg.tenant_id = $2 AND cg.year = $3 AND cg.active
        UNION ALL
       SELECT cg.id, cg.id, cg.name, su.name, 'Regente', NULL, 0, cg.year, true
         FROM class_groups cg JOIN school_units su ON su.id = cg.school_unit_id
        WHERE cg.homeroom_teacher_id = $1 AND cg.tenant_id = $2 AND cg.year = $3 AND cg.active
        ORDER BY 3, 5`,
      [id, tenant_id, year],
    ),
    db.query<Constraint>(
      `SELECT id, type, priority, days_of_week, description, active, value, time_from, time_to, slot_order, min_gap_slots
         FROM teacher_constraints
        WHERE teacher_id = $1 AND tenant_id = $2 AND active
        ORDER BY created_at DESC`,
      [id, tenant_id],
    ),
    db.query<{ id: string; name: string; color: string | null }>(
      `SELECT s.id, s.name, s.color FROM teacher_subjects ts JOIN subjects s ON s.id = ts.subject_id
        WHERE ts.teacher_id = $1 AND ts.tenant_id = $2 ORDER BY s.name`,
      [id, tenant_id],
    ),
  ])

  if (!teacher) notFound()

  return (
    <div className="max-w-2xl space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate">
        <Link href="/dashboard/teachers" className="hover:text-navy transition-colors">
          Professores
        </Link>
        <span>/</span>
        <span className="text-navy font-medium">{teacher.name}</span>
      </div>

      {/* Card de dados */}
      <Card className="border border-border shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-navy/10 rounded-full p-3">
                <UserCircle className="w-8 h-8 text-navy" />
              </div>
              <div>
                <h1 className="page-title text-2xl sm:text-2xl">{teacher.name}</h1>
                <Badge
                  className={
                    teacher.active
                      ? 'bg-emerald-100 text-emerald-700 border-emerald-200 mt-1'
                      : 'bg-gray-100 text-gray-500 border-gray-200 mt-1'
                  }
                >
                  {teacher.active ? 'Ativo' : 'Inativo'}
                </Badge>
              </div>
            </div>
            {canEdit && (
              <Link
                href={`/dashboard/teachers/${teacher.id}/edit`}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'shrink-0 cursor-pointer'
                )}
              >
                <Pencil className="h-4 w-4" />
                Editar Dados
              </Link>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Restrições */}
      <Card className="border border-border shadow-sm">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-ocre/10 rounded-lg p-2.5">
                <ShieldAlert className="w-5 h-5 text-ocre" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-navy">Restrições</h2>
                <p className="text-slate text-sm mt-0.5">
                  {(constraints ?? []).length === 0
                    ? 'Nenhuma restrição ativa.'
                    : `${(constraints ?? []).length} restrição${(constraints ?? []).length !== 1 ? 'ões' : ''} ativa${(constraints ?? []).length !== 1 ? 's' : ''}`}
                </p>
              </div>
            </div>
            {canEdit && (
              <Link
                href={`/dashboard/constraints/new?teacherId=${teacher.id}`}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'sm' }),
                  'shrink-0 cursor-pointer gap-1.5'
                )}
              >
                <Plus className="h-4 w-4" />
                Adicionar
              </Link>
            )}
          </div>

          {/* Lista de restrições ativas */}
          {(constraints ?? []).length > 0 && (
            <div className="space-y-2">
              {(constraints ?? []).map((c) => {
                const meta = CONSTRAINT_META[c.type] ?? CONSTRAINT_META.CUSTOM
                const Icon = meta.icon
                const isMandatory = c.priority === 'MANDATORY'
                const days = (c.days_of_week ?? []) as number[]

                return (
                  <div
                    key={c.id}
                    className="flex items-start gap-3 p-3 rounded-lg border border-border bg-gray-50/50"
                  >
                    <div className="shrink-0 p-1.5 rounded-md bg-white border border-border mt-0.5">
                      <Icon className={cn('h-3.5 w-3.5', meta.iconColor)} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-navy">{meta.label}</span>
                        <Badge
                          className={
                            isMandatory
                              ? 'bg-red-100 text-red-700 border-red-200 text-xs py-0'
                              : 'bg-amber-100 text-amber-700 border-amber-200 text-xs py-0'
                          }
                        >
                          {isMandatory ? 'Obrigatória' : 'Preferencial'}
                        </Badge>
                      </div>
                      {c.description && (
                        <p className="text-xs text-slate leading-relaxed">{c.description}</p>
                      )}
                      {days.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {days.sort().map((day) => (
                            <span
                              key={day}
                              className="text-xs px-1.5 py-0.5 rounded bg-navy/10 text-navy font-medium"
                            >
                              {DAY_LABELS[day] ?? day}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              <div className="pt-1">
                <Link
                  href="/dashboard/constraints"
                  className="text-xs text-navy hover:underline font-medium"
                >
                  Gerenciar todas as restrições →
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Disciplinas que leciona */}
      <Card className="border border-border shadow-sm">
        <CardContent className="pt-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-navy">Disciplinas que leciona</h2>
              <p className="text-slate text-sm mt-0.5">
                {linkedSubjects.length === 0 ? 'Nenhuma disciplina vinculada: este professor não aparece ao escolher o professor de uma turma.' : 'Só estas aparecem ao escolher o professor de uma turma.'}
              </p>
            </div>
            {canEdit && (
              <Link href={`/dashboard/cadastros?tipo=professores&editar=${teacher.id}`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0 cursor-pointer')}>
                <Pencil className="h-4 w-4" /> Editar
              </Link>
            )}
          </div>
          {linkedSubjects.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {linkedSubjects.map((s) => (
                <li key={s.id} className="chip gap-1.5 bg-white ring-1 ring-areia-escura">
                  <i className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color ?? '#5D6678' }} aria-hidden />
                  {s.name}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Carga no ano */}
      <Card className="border border-border shadow-sm">
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="bg-teal/10 rounded-lg p-2.5">
              <BookOpen className="w-5 h-5 text-teal" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy">Carga em {year}</h2>
              <p className="text-slate text-sm mt-0.5">
                {load.length === 0
                  ? 'Nenhuma disciplina atribuída neste ano.'
                  : `${load.reduce((n, l) => n + l.weekly, 0)} aulas por semana${teacher.max_weekly_lessons ? ` de ${teacher.max_weekly_lessons} possíveis` : ''} em ${new Set(load.map((l) => l.class_group_id)).size} turma(s).`}
              </p>
            </div>
            {teacher.max_weekly_lessons != null && (
              <Badge
                className={cn(
                  'ml-auto',
                  load.reduce((n, l) => n + l.weekly, 0) > teacher.max_weekly_lessons
                    ? 'bg-red-100 text-red-700 border-red-200'
                    : 'bg-emerald-100 text-emerald-700 border-emerald-200'
                )}
              >
                {load.reduce((n, l) => n + l.weekly, 0)}/{teacher.max_weekly_lessons}
              </Badge>
            )}
          </div>
          {load.length > 0 && (
            <table className="tabela tabela-compacta">
              <thead>
                <tr>
                  <th>Turma</th>
                  <th>Disciplina</th>
                  <th className="text-right">Aulas / sem</th>
                </tr>
              </thead>
              <tbody>
                {load.map((l) => (
                  <tr key={`${l.class_subject_id}-${l.homeroom}`}>
                    <td>
                      <Link href={`/dashboard/cadastros/turmas/${l.class_group_id}?passo=4`} className="font-medium text-navy hover:underline">
                        {l.class_name}
                      </Link>
                      <span className="block text-xs text-slate">{l.unit_name}</span>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        {l.subject_color && <i className="h-2.5 w-2.5 rounded-sm" style={{ background: l.subject_color }} aria-hidden />}
                        {l.homeroom ? <span className="text-teal">Regente</span> : l.subject_name}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{l.homeroom ? '—' : l.weekly}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
