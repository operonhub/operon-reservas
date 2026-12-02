import Link from "next/link"
import { CalendarDays } from "lucide-react"
import { importedLabel, type CalendarSource } from "@/lib/calendar-sources"
import { formatDay, nightsBetween } from "@/lib/format"
import { ENTER_VIEW } from "@/lib/motion"

export type ImportedStay = {
  id: string
  unitName: string
  source: CalendarSource
  start: string
  /** Día de salida (exclusivo), igual que check_out. */
  end: string
}

/**
 * Estadías que llegaron por el calendario de Booking/Airbnb. No son reservas
 * de Operon (la plataforma solo comparte las fechas), pero el dueño tiene que
 * verlas acá: si no, una reserva de Booking no figura en ninguna lista.
 */
export function ImportedStays({ rows }: { rows: ImportedStay[] }) {
  if (rows.length === 0) return null
  return (
    <section className={`${ENTER_VIEW} space-y-2.5`}>
      <div>
        <h2 className="label-mono text-muted-foreground">
          Próximas por Booking / Airbnb · {rows.length}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Llegan solas desde el calendario de cada plataforma y ya están bloqueadas. Booking y Airbnb
          solo comparten las fechas: el nombre del huésped y el pago los ves en la plataforma.
        </p>
      </div>
      <ul className="space-y-2">
        {rows.map((r) => {
          const nights = nightsBetween(r.start, r.end)
          return (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-3"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary">
                <CalendarDays className="size-4 text-muted-foreground" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-heading text-base font-semibold tracking-tight">
                  {importedLabel(r.source, nights)}
                </span>
                <span className="label-mono text-muted-foreground">{r.unitName}</span>
              </span>
              <span className="text-sm tabular-nums">
                {formatDay(r.start)} → {formatDay(r.end)}
                <span className="ml-2 text-muted-foreground">
                  {nights} {nights === 1 ? "noche" : "noches"}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
      <Link href="/calendario" className="inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">
        Verlas en el calendario
      </Link>
    </section>
  )
}
