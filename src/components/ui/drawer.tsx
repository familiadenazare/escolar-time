'use client'

import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

/**
 * Painel lateral (direita no computador, folha de baixo no celular) para
 * criar e editar sem sair da lista.
 */
export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-marinho-escuro/45 sm:items-stretch" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-areia-escura bg-white shadow-2xl sm:h-full sm:max-h-none sm:w-[460px] sm:rounded-none sm:border-y-0 sm:border-r-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-areia-escura px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-marinho">{title}</h2>
            {subtitle && <p className="text-xs text-cinza">{subtitle}</p>}
          </div>
          <button className="btn-ghost min-h-0 px-2 py-1" onClick={onClose} aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}
