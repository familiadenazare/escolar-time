import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSessionProfile } from '@/lib/auth/session'
import { getSelectedYear, YEAR_STATUS_LABELS } from '@/lib/academic-year'
import { Sidebar } from '@/components/layout/sidebar'
import { CanEditProvider } from '@/components/auth/can-edit'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'
import { canEdit } from '@/lib/auth/roles'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Sem perfil ativo (cookie inválido ou perfil desativado), sem acesso.
  const profile = await getSessionProfile()
  if (!profile) redirect('/auth/signout?error=inactive')

  const editor = canEdit(profile.role)
  const selected = await getSelectedYear(profile.tenant_id)
  const current = selected.years.find((y) => y.status === 'EM_CURSO')

  return (
    <CanEditProvider canEdit={editor}>
      <div className="flex min-h-screen flex-col md:flex-row">
        <Sidebar
          userName={profile.name || profile.email}
          userEmail={profile.email}
          role={profile.role}
          isAdmin={profile.role === 'ADMIN'}
          canEdit={editor}
          academicYear={selected.year}
          academicYears={selected.years}
        />
        <main className="min-w-0 flex-1 bg-areia">
          <div className="mx-auto w-full max-w-[1480px] p-4 pb-24 sm:p-6 md:pb-8 lg:p-8">
            {selected.status !== 'EM_CURSO' && (
              <div
                role="status"
                className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dourado/40 bg-dourado/10 px-3 py-2.5 text-sm text-dourado-escuro"
              >
                <span>
                  Você está vendo o ano letivo de <b>{selected.year}</b> ({YEAR_STATUS_LABELS[selected.status].toLowerCase()}).
                  {current && current.year !== selected.year && <> O ano em curso é {current.year}.</>}
                </span>
                <Link href="/dashboard/cadastros?tipo=anos" className="font-semibold underline">
                  Anos letivos
                </Link>
              </div>
            )}
            <Breadcrumbs />
            {/* Trocar o ano remonta a página: listas carregadas no navegador não ficam do ano anterior. */}
            <div key={selected.year}>{children}</div>
          </div>
        </main>
      </div>
    </CanEditProvider>
  )
}
