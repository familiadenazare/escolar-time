import { Card, CardContent } from '@/components/ui/card'

/**
 * Moldura dos formulários de cadastro. Em página própria, um cartão; dentro
 * do painel lateral de Cadastros (`embedded`), só o conteúdo.
 */
export function FormShell({ embedded, children }: { embedded?: boolean; children: React.ReactNode }) {
  if (embedded) return <>{children}</>
  return (
    <Card className="border border-border shadow-sm">
      <CardContent className="pt-6">{children}</CardContent>
    </Card>
  )
}

/** Props comuns dos formulários que também abrem no painel lateral. */
export type EmbeddedFormProps = {
  /** Dentro do painel lateral: sem cartão, e ao salvar/cancelar chama os callbacks em vez de navegar. */
  embedded?: boolean
  /** Ao salvar; recebe o id do registro (novo ou editado) quando o formulário o conhece. */
  onDone?: (id?: string) => void
  onCancel?: () => void
}
