// Tela de entrada no mesmo formato da Preceptoria: painel azul-marinho com o
// brasão de um lado, acesso do outro (no celular, o painel vira faixa no topo).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-white">{children}</div>
}
