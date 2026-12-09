import { requireProfile } from '@/lib/auth/session'
import { listActiveUnits } from '@/lib/queries'
import { AssignmentsManager } from '@/components/assignments/assignments-manager'
import { getSelectedYear } from '@/lib/academic-year'

export default async function AssignmentsPage() {
  const { tenant_id } = await requireProfile()
  const [units, { year }] = await Promise.all([listActiveUnits(tenant_id), getSelectedYear(tenant_id)])
  return <AssignmentsManager units={units} academicYear={year} />
}
