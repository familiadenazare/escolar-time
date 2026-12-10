import { redirect } from 'next/navigation'

// Atribuições agora são feitas no Mapa de Cadastros e Atribuições.
export default function Page() {
  redirect('/dashboard/cadastros')
}
