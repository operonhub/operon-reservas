/**
 * De dónde vienen los bloqueos importados de un calendario (0023): la
 * plataforma cuyo link pegó el dueño en la unidad.
 */
export type CalendarSource = "airbnb" | "booking"

export const CALENDAR_SOURCE_NAMES: Record<CalendarSource, string> = { airbnb: "Airbnb", booking: "Booking" }

/** Lo que dice la base en `external_source`, o null si el bloqueo se cargó a mano. */
export function asCalendarSource(value: unknown): CalendarSource | null {
  return value === "airbnb" || value === "booking" ? value : null
}

/**
 * El link de iCal no distingue una reserva de un cierre: Booking manda igual
 * "todavía no abrí esa temporada" (meses enteros). Más de esto no es una
 * estadía real y no se puede llamar "reserva".
 */
export const MAX_IMPORTED_STAY_NIGHTS = 30

/** Cómo se llama lo que llegó de una plataforma: reserva, o fechas cerradas si es muy largo. */
export function importedLabel(source: CalendarSource, nights?: number): string {
  const name = CALENDAR_SOURCE_NAMES[source]
  return nights !== undefined && nights > MAX_IMPORTED_STAY_NIGHTS
    ? `Fechas cerradas en ${name}`
    : `Reserva en ${name}`
}

/** Cómo se llama en el calendario un bloqueo: su motivo, o de dónde viene, o "Bloqueo". */
export function blockLabel(
  reason: string | null | undefined,
  source: CalendarSource | null,
  nights?: number
): string {
  const text = reason?.trim()
  if (text) return text
  return source ? importedLabel(source, nights) : "Bloqueo"
}
