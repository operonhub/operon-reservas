"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight, CircleAlert, X } from "lucide-react"
import { SOURCE_LABELS, type OrgConflictRow } from "@/lib/operon/ical"
import { ENTER_UP } from "@/lib/motion"
import { cn } from "@/lib/utils"

/**
 * Aviso flotante de posibles dobles reservas (0049). Aparece en Inicio
 * mientras Booking/Airbnb den por ocupados días que ya tienen otra reserva, y
 * se va solo cuando el próximo sync ve que dejaron de pisarse.
 *
 * "Entendido" lo achica a una píldora, no lo borra: una sobreventa sin
 * resolver no puede desaparecer de la vista. Si aparece una nueva, se vuelve
 * a abrir aunque la anterior se haya achicado.
 */

const STORAGE_KEY = "operon:sobreventas-vistas"

/** "2027-02-01" -> { d: "1", m: "feb", y: "2027" }. */
function parts(iso: string) {
  const m = new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString("es-AR", { month: "short", timeZone: "UTC" })
    .replace(".", "")
  return { d: String(Number(iso.slice(8, 10))), m, y: iso.slice(0, 4) }
}

/** "18 → 23 ago 2026", "28 ago → 2 sep 2026" o, si cambia el año, los dos completos. */
function range(a: string, b: string) {
  const x = parts(a)
  const y = parts(b)
  if (x.y !== y.y) return `${x.d} ${x.m} ${x.y} → ${y.d} ${y.m} ${y.y}`
  if (x.m !== y.m) return `${x.d} ${x.m} → ${y.d} ${y.m} ${y.y}`
  return `${x.d} → ${y.d} ${y.m} ${y.y}`
}

function otherLabel(row: OrgConflictRow) {
  if (row.other_kind === "reservation") {
    return row.reservation_code ? `tu reserva ${row.reservation_code}` : "una reserva del panel"
  }
  return `lo ocupado en ${SOURCE_LABELS[row.other_kind]}`
}

export function OverbookingAlert({ rows }: { rows: OrgConflictRow[] }) {
  const signature = rows.map((r) => r.id).sort((a, b) => a - b).join(",")
  // null hasta leer lo que la persona ya había achicado: localStorage solo
  // existe en el navegador, y arrancar abierto lo hacía parpadear al recargar.
  const [open, setOpen] = useState<boolean | null>(null)

  useEffect(() => {
    const seen = new Set((localStorage.getItem(STORAGE_KEY) ?? "").split(",").filter(Boolean))
    const allSeen = rows.every((r) => seen.has(String(r.id)))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
    setOpen(!allSeen)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cambia solo si cambian los choques
  }, [signature])

  if (rows.length === 0 || open === null) return null

  const title = rows.length === 1 ? "Posible doble reserva" : `${rows.length} posibles dobles reservas`

  function minimize() {
    localStorage.setItem(STORAGE_KEY, signature)
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          ENTER_UP,
          "fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full bg-destructive px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-destructive/25 transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-destructive/40 focus-visible:outline-none motion-reduce:hover:translate-y-0 sm:right-6 sm:bottom-6"
        )}
      >
        <CircleAlert className="size-4" />
        {title}
      </button>
    )
  }

  return (
    <section
      role="alert"
      aria-label={title}
      className={cn(
        ENTER_UP,
        "fixed inset-x-3 bottom-3 z-40 flex max-h-[min(34rem,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-destructive/30 bg-popover text-popover-foreground shadow-2xl shadow-foreground/15 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[25rem]"
      )}
    >
      <header className="flex items-start gap-3 border-b border-destructive/20 bg-destructive/10 px-4 py-3.5">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive text-white">
          <CircleAlert className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="label-mono text-destructive">Revisá tus calendarios</p>
          <h2 className="mt-0.5 font-heading text-base leading-tight font-semibold">{title}</h2>
        </div>
        <button
          type="button"
          onClick={minimize}
          aria-label="Achicar aviso"
          className="-mt-1 -mr-1 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X className="size-4" />
        </button>
      </header>

      <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} className="px-4 py-3 text-sm">
            <p className="font-heading font-semibold">{r.unit_name}</p>
            <p className="mt-1 text-muted-foreground">
              <span className="text-foreground">{SOURCE_LABELS[r.source]}</span> tiene ocupado{" "}
              <span className="font-mono text-xs whitespace-nowrap text-foreground tabular-nums">
                {range(r.desde, r.hasta)}
              </span>
            </p>
            <p className="text-muted-foreground">
              y se pisa con {otherLabel(r)}{" "}
              <span className="font-mono text-xs whitespace-nowrap text-foreground tabular-nums">
                ({range(r.other_desde, r.other_hasta)})
              </span>
            </p>
            {r.reservation_id && (
              <Link
                href={`/reservas/${r.reservation_id}`}
                className="label-mono mt-2 inline-flex items-center gap-1 rounded-md text-primary transition-colors hover:text-primary/80 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                Ver reserva <ArrowRight className="size-3" />
              </Link>
            )}
          </li>
        ))}
      </ul>

      <footer className="space-y-3 border-t bg-muted/40 px-4 py-3.5">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Fijate cuál de las dos vale y cancelá la otra, acá o en la plataforma. El aviso se va solo
          cuando dejan de pisarse.
        </p>
        <button
          type="button"
          onClick={minimize}
          className="w-full rounded-lg bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Entendido, lo reviso
        </button>
      </footer>
    </section>
  )
}
