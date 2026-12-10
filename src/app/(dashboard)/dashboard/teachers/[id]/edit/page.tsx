import { redirect } from 'next/navigation'

// Endereço antigo: o cadastro agora fica em Cadastros e Atribuições.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/dashboard/cadastros?tipo=professores&editar=${id}`)
}
