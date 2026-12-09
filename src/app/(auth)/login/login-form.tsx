'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'

import { ALLOWED_EMAIL_DOMAIN } from '@/lib/auth/allowed-domain'

const CALLBACK_ERRORS: Record<string, string> = {
  domain: `Use uma conta Google @${ALLOWED_EMAIL_DOMAIN}.`,
  no_profile:
    'Não foi possível criar seu acesso. Tente novamente ou fale com o administrador.',
  oauth: 'Não foi possível entrar com o Google. Tente novamente.',
  inactive: 'Seu acesso está desativado. Fale com o administrador.',
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.87c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.28a7.2 7.2 0 0 1 0-4.56V6.63H1.27a12 12 0 0 0 0 10.74l4-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.63l4 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  )
}

/** Login só com a conta Google da escola (o app não guarda senhas). */
export function LoginForm({ callbackError }: { callbackError?: string }) {
  const [loading, setLoading] = useState(false)
  const error = callbackError ? (CALLBACK_ERRORS[callbackError] ?? CALLBACK_ERRORS.oauth) : null

  return (
    <main className="min-h-dvh bg-white lg:grid lg:grid-cols-[1fr_1fr]">
      <section className="flex min-h-44 items-center justify-center gap-5 bg-marinho px-6 pb-8 pt-[calc(env(safe-area-inset-top)+2rem)] text-white lg:min-h-dvh lg:flex-col lg:gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/brasao-cafn.svg"
          alt="Brasão do Colégio Arquidiocesano Família de Nazaré"
          className="h-[72px] w-[58px] object-contain lg:h-[112px] lg:w-[88px]"
        />
        <div className="lg:text-center">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-dourado-claro">Colégio Arquidiocesano</p>
          <h1 className="mt-1 text-lg leading-tight font-semibold lg:mt-3 lg:text-2xl" style={{ fontFamily: 'inherit', letterSpacing: 0 }}>
            Família de Nazaré
          </h1>
          <p className="mt-1 text-sm text-white/75 lg:mt-5">Pedagógico · Horários e Diários</p>
        </div>
      </section>

      <section className="flex items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
        <div className="w-full max-w-md space-y-5">
          <header>
            <h2 className="page-title text-3xl">Acesse sua conta</h2>
            <p className="mt-2 text-sm text-cinza">Entre com a sua conta Google @{ALLOWED_EMAIL_DOMAIN}.</p>
          </header>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-vermelho">
              {error}
            </p>
          )}

          <a
            href="/auth/google"
            role="button"
            onClick={() => setLoading(true)}
            className="btn min-h-12 w-full gap-3 border border-areia-escura bg-white text-marinho hover:bg-areia"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon />}
            Fazer login com o Google
          </a>

          <p className="text-xs text-cinza">
            No primeiro acesso você entra como visualizador. Para editar, peça ao administrador.
          </p>
        </div>
      </section>
    </main>
  )
}
