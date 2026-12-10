import { redirect } from 'next/navigation'

// Endereço antigo: o cadastro agora fica em Cadastros e Atribuições.
export default function Page() {
  redirect('/dashboard/cadastros?tipo=disciplinas&novo=1')
}
