import { HorariosTabs } from '@/components/layout/horarios-tabs'

/** Tudo de horários numa página só: as subabas levam para cada parte. */
export default function HorariosLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <HorariosTabs />
      {children}
    </div>
  )
}
