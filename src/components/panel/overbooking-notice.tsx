import { Suspense } from "react"
import { createClient } from "@/lib/supabase/server"
import type { OrgConflictRow } from "@/lib/operon/ical"
import { OverbookingAlert } from "./overbooking-alert"

/**
 * Aviso de posibles dobles reservas (0049) para Inicio, Calendario y Reservas:
 * las pantallas donde el cliente va a resolverlas.
 *
 * Va en cada página y no en el layout: el layout no se vuelve a renderizar al
 * navegar, así que el aviso seguiría ahí después de cancelar la reserva que
 * se pisaba. Se trae sus propios datos dentro de un Suspense, para que la
 * pantalla no espere a esta consulta para aparecer.
 */
export function OverbookingNotice({ organizationId }: { organizationId: string }) {
  return (
    <Suspense fallback={null}>
      <Load organizationId={organizationId} />
    </Suspense>
  )
}

async function Load({ organizationId }: { organizationId: string }) {
  const supabase = await createClient()
  const { data } = await supabase.rpc("ical_conflicts_for_org", { p_org: organizationId })
  return <OverbookingAlert rows={(data ?? []) as OrgConflictRow[]} />
}
