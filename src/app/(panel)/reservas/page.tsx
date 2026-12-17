import { requireContext } from "@/lib/auth"
import { OverbookingNotice } from "@/components/panel/overbooking-notice"
import { createClient } from "@/lib/supabase/server"
import { NewReservationDialog } from "@/components/reservations/new-reservation-dialog"
import { FilterBar } from "@/components/reservations/filter-bar"
import { ReservationsBoard, type ReservationRow } from "@/components/reservations/reservations-board"
import { ReservationHistoryDialog } from "@/components/reservations/reservation-history"
import { ImportedStays, type ImportedStay } from "@/components/reservations/imported-stays"
import { asCalendarSource } from "@/lib/calendar-sources"
import { parseRange } from "@/lib/zone-month/your-property"
import { canDeleteReservations, canSetSpecialPrice } from "@/lib/roles"
import { deleteBlocker } from "@/lib/reservation-rules"
import { OperonArc } from "@/components/brand/operon-arc"
import { ENTER_VIEW } from "@/lib/motion"
import { todayISO, nightsBetween } from "@/lib/format"
import type { Enums } from "@/lib/supabase/types"

export default async function ReservasPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>
}) {
  const { f = "proximas" } = await searchParams
  const ctx = await requireContext()
  const supabase = await createClient()
  const today = todayISO()

  let query = supabase
    .from("reservations")
    .select(
      "id, code, unit_id, check_in, check_out, guests_count, status, source, total_amount, deposit_amount, list_amount, price_override, price_override_note, currency, notes, created_at, updated_at, guests(id, full_name, email, phone), units(name, capacity), payments(amount, status, kind, paid_at, mp_init_point)"
    )
    .eq("organization_id", ctx.organizationId)

  switch (f) {
    case "pendientes":
      query = query.in("status", ["inquiry", "pending", "pending_payment"])
      break
    case "confirmadas":
      query = query.eq("status", "confirmed")
      break
    case "canceladas":
      query = query.eq("status", "cancelled")
      break
    case "expiradas":
      query = query.eq("status", "expired")
      break
    case "finalizadas":
      query = query.eq("status", "completed")
      break
    case "todas":
      break
    default: // proximas
      query = query.gte("check_in", today).not("status", "in", "(cancelled,expired)")
  }

  // Lo que llega por el calendario de Booking/Airbnb no es una fila de
  // reservations: se lista aparte en los filtros que miran hacia adelante.
  const showImported = f === "proximas" || f === "confirmadas" || f === "todas"

  const [{ data: reservations }, { data: units }, { data: importedOcc }] = await Promise.all([
    query.order("check_in", { ascending: true }).limit(200),
    supabase
      .from("units")
      .select("id, name, capacity")
      .eq("organization_id", ctx.organizationId)
      .eq("is_active", true)
      .order("position"),
    showImported
      ? supabase
          .from("unit_occupancy")
          .select("id, during, external_source, units(name)")
          .eq("organization_id", ctx.organizationId)
          .eq("kind", "block")
          .not("external_source", "is", null)
          .overlaps("during", `[${today},2100-01-01)`)
          .limit(200)
      : Promise.resolve({ data: null }),
  ])

  const imported: ImportedStay[] = (importedOcc ?? [])
    .map((o): ImportedStay | null => {
      const range = parseRange(String(o.during))
      const source = asCalendarSource(o.external_source)
      if (!range || !source || range.end <= today) return null
      const uRaw = o.units as { name: string } | { name: string }[] | null
      const unit = Array.isArray(uRaw) ? uRaw[0] : uRaw
      return { id: o.id, unitName: unit?.name ?? "—", source, start: range.start, end: range.end }
    })
    .filter((r): r is ImportedStay => r !== null)
    .sort((a, b) => a.start.localeCompare(b.start) || a.unitName.localeCompare(b.unitName))

  type Guest = {
    id: string
    full_name: string
    email: string | null
    phone: string | null
  }
  type Unit = { name: string; capacity: number }
  type Payment = {
    amount: number
    status: string
    kind: string
    paid_at: string | null
    mp_init_point: string | null
  }

  const rows: ReservationRow[] = (reservations ?? []).map((r) => {
    const gRaw = r.guests as Guest | Guest[] | null
    const guest = Array.isArray(gRaw) ? gRaw[0] : gRaw
    const uRaw = r.units as Unit | Unit[] | null
    const unit = Array.isArray(uRaw) ? uRaw[0] : uRaw
    const payments = (r.payments as Payment[] | null) ?? []
    const paid = payments
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + Number(p.amount), 0)

    return {
      id: r.id,
      code: r.code,
      status: r.status as Enums<"reservation_status">,
      source: r.source as Enums<"reservation_source">,
      checkIn: r.check_in,
      checkOut: r.check_out,
      nights: nightsBetween(r.check_in, r.check_out),
      guestsCount: r.guests_count,
      guestId: guest?.id ?? null,
      guestName: guest?.full_name ?? "—",
      guestEmail: guest?.email ?? null,
      guestPhone: guest?.phone ?? null,
      unitId: r.unit_id,
      unitName: unit?.name ?? "—",
      unitCapacity: unit?.capacity ?? null,
      totalAmount: r.total_amount,
      depositAmount: r.deposit_amount,
      listAmount: r.list_amount,
      priceOverride: r.price_override,
      priceOverrideNote: r.price_override_note,
      paidAmount: paid,
      currency: r.currency,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      payments: payments.map((p) => ({
        amount: Number(p.amount),
        status: p.status,
        kind: p.kind,
        paidAt: p.paid_at,
      })),
      deleteBlocker: deleteBlocker(
        payments,
        payments.some((p) => p.status === "pending" && Boolean(p.mp_init_point))
      ),
    }
  })
  const canDelete = canDeleteReservations(ctx.role)
  const canSetPrice = canSetSpecialPrice(ctx.role)

  return (
    <div className="relative p-4 space-y-5 sm:p-6">
      <OperonArc className="inset-0" size={560} thickness={70} corner="bottom-right" />

      <header className={`${ENTER_VIEW} flex flex-wrap items-end justify-between gap-4`}>
        <div>
          <p className="label-mono text-primary">{ctx.organizationName}</p>
          <h1 className="mt-1 text-2xl leading-tight font-semibold sm:text-[28px]">Reservas</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canDelete && <ReservationHistoryDialog />}
          {(units ?? []).length > 0 && (
            <NewReservationDialog units={units ?? []} canSetPrice={canSetPrice} />
          )}
        </div>
      </header>

      <div className={ENTER_VIEW}>
        <FilterBar active={f} />
      </div>

      <ReservationsBoard
        rows={rows}
        today={today}
        units={units ?? []}
        canDelete={canDelete}
        canSetPrice={canSetPrice}
      />

      <ImportedStays rows={imported} />
      <OverbookingNotice organizationId={ctx.organizationId} />
    </div>
  )
}
