import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CircleAlert, CircleCheck, CircleDashed, ExternalLink } from "lucide-react"
import { dateTime, relative, shortDate } from "@/lib/operon/format"
import {
  ACTION_LABELS,
  RESERVATION_STATUS_LABELS,
  ROLE_LABELS,
  type AuditEntry,
  type ClientDetail,
} from "@/lib/operon/types"
import { siteUrl } from "@/lib/site-url"
import { importedLabel } from "@/lib/calendar-sources"
import { nightsBetween } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"
import { cn } from "@/lib/utils"
import { MpBadge } from "../../badges"
import { MemberActions } from "./member-actions"
import { OrgStatusAction } from "./org-actions"
import { ZoneMonthCard } from "./zone-month-card"
import { WebsiteCard } from "./website-card"
import { IcalReleaseButton } from "./ical-release-button"
import { buildSnippet } from "@/lib/operon/website"
import type { ZoneOverview } from "@/lib/operon/zone"
import {
  SOURCE_LABELS, STATE_LABELS, conflictWith, icalErrorLabel, isIcalConflict, isIcalProblem, missingFate,
  type IcalAttentionRow, type IcalStatusRow, type ImportedStayRow,
} from "@/lib/operon/ical"
import { isZoneMonthEnabled } from "@/lib/zone-month/flag"
import { ZONE_MONTH_LABEL } from "@/lib/zone-month/content"

export const metadata: Metadata = {
  title: "Ficha de cliente · Operon",
  robots: { index: false, follow: false },
}

// "Generar ahora" corre la IA dentro de la acción de esta página.
export const maxDuration = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function currentTime() {
  return Date.now()
}

/** La plantilla del widget vive en el repo (una sola copia): src/lib/widget/booking-widget.html. */
function widgetTemplate() {
  return readFileSync(join(process.cwd(), "src", "lib", "widget", "booking-widget.html"), "utf8")
}

/** Mes actual y próximo en UTC, igual que las RPC de Tu zona. */
function zoneMonths(now: number) {
  const d = new Date(now)
  const iso = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
  return { current: iso(d.getUTCFullYear(), d.getUTCMonth()), next: iso(d.getUTCFullYear(), d.getUTCMonth() + 1) }
}

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()

  const supabase = await createClient()
  const [{ data, error }, { data: logData }, { data: zoneData }, { data: icalData }, { data: contact }, { data: attentionData }, { data: importedData }] = await Promise.all([
    supabase.rpc("operon_client_detail", { p_org: id }),
    supabase.rpc("operon_audit_log", { p_org: id, p_limit: 20 }),
    supabase.rpc("operon_zone_month_overview", { p_org: id }),
    supabase.rpc("operon_ical_overview", { p_org: id }),
    supabase.from("properties").select("whatsapp").eq("organization_id", id).order("created_at").limit(1).maybeSingle(),
    supabase.rpc("operon_ical_attention", { p_org: id }),
    supabase.rpc("operon_imported_stays", { p_org: id }),
  ])
  if (error || !data) notFound()

  const d = data as unknown as ClientDetail
  const log = (logData ?? []) as AuditEntry[]
  const zoneOverview = ((zoneData ?? []) as unknown as ZoneOverview[])[0] ?? null
  const calendars = (icalData ?? []) as IcalStatusRow[]
  const attention = (attentionData ?? []) as IcalAttentionRow[]
  const imported = (importedData ?? []) as ImportedStayRow[]
  const now = currentTime()
  const publicUrl = `${await siteUrl()}/reservar/${d.org.slug}`
  const owners = d.members.filter((m) => m.role === "owner").length
  const suspended = Boolean(d.org.suspended_at)

  const units = d.units.filter((u) => u.is_active)
  const widget = buildSnippet(widgetTemplate(), { slug: d.org.slug, whatsapp: contact?.whatsapp })
  const setup = [
    { label: "Seña configurada", done: d.properties.some((p) => p.deposit_configured) },
    { label: "Mercado Pago conectado", done: d.mercadopago.connected },
    { label: "Compartió su link de reservas", done: Boolean(d.org.link_shared_at) },
    { label: "Su web tiene el widget conectado", done: d.org.website_status === "connected", optional: true },
    { label: "Fotos en todas las unidades", done: units.length > 0 && units.every((u) => u.has_photo) },
    { label: "Datos de contacto cargados", done: d.properties.some((p) => p.has_contact) },
    {
      label: "Calendario de Airbnb o Booking conectado",
      done: units.some((u) => u.airbnb_configured || u.booking_configured),
      optional: true,
    },
  ]

  return (
    <>
      <Link
        href="/operon"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Clientes
      </Link>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl leading-tight font-semibold sm:text-[28px]">{d.org.name}</h1>
            {suspended && (
              <span className="label-mono rounded-md bg-destructive/15 px-2 py-1 text-destructive">
                Suspendido
              </span>
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs hover:text-foreground hover:underline"
            >
              /reservar/{d.org.slug} <ExternalLink className="size-3" />
            </a>
            <span>Alta {shortDate(d.org.created_at)}</span>
          </p>
        </div>
        <OrgStatusAction orgId={d.org.id} orgName={d.org.name} suspended={suspended} />
      </header>

      {suspended && (
        <div role="status" className="mt-5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">
            Suspendido {relative(d.org.suspended_at!, now)}
            {d.org.suspension?.actor_email && ` por ${d.org.suspension.actor_email}`}
          </p>
          {d.org.suspension?.reason && <p className="mt-1">Motivo: {d.org.suspension.reason}</p>}
          <p className="mt-1 text-muted-foreground">
            El equipo no entra al panel y la página de reservas no acepta reservas nuevas. Los pagos en
            curso y el calendario que leen Airbnb y Booking siguen funcionando.
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Section title="Equipo" className="lg:col-span-2">
          <ul className="divide-y">
            {d.members.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium">
                    {m.full_name || "Sin nombre"}
                    <span className="label-mono ml-2 text-muted-foreground">{ROLE_LABELS[m.role]}</span>
                    {m.is_platform_admin && (
                      <span className="label-mono ml-2 text-primary">Admin Operon</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.last_sign_in_at ? `Último ingreso ${relative(m.last_sign_in_at, now)}` : "Nunca inició sesión"}
                  </p>
                </div>
                <MemberActions
                  orgId={d.org.id}
                  member={m}
                  isLastOwner={m.role === "owner" && owners <= 1}
                  isPlatformAdmin={m.is_platform_admin}
                />
              </li>
            ))}
            {d.members.length === 0 && <li className="text-sm text-muted-foreground">Sin miembros.</li>}
          </ul>
        </Section>

        <Section title="Configuración">
          <ul className="space-y-2 text-sm">
            {setup.map((item) => (
              <li key={item.label} className="flex items-start gap-2">
                {item.done ? (
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
                ) : (
                  <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <span className={cn(!item.done && "text-muted-foreground")}>
                  {item.label}
                  {item.optional && !item.done && <span className="text-xs"> (opcional)</span>}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t pt-3">
            <MpBadge connected={d.mercadopago.connected} live={d.mercadopago.live} />
          </div>
        </Section>

        <Section title="Uso" className="lg:col-span-2">
          <div className="grid grid-cols-3 gap-3">
            <Figure label="Este mes" value={d.reservations.month} />
            <Figure label="En total" value={d.reservations.total} />
            <Figure
              label="Última reserva"
              text={d.reservations.last_at ? relative(d.reservations.last_at, now) : "Nunca"}
            />
          </div>
          {Object.keys(d.reservations.by_status).length > 0 && (
            <p className="mt-3 flex flex-wrap gap-1.5">
              {Object.entries(d.reservations.by_status).map(([status, n]) => (
                <span key={status} className="label-mono rounded-md bg-muted px-2 py-1 text-muted-foreground">
                  {RESERVATION_STATUS_LABELS[status] ?? status} · {n}
                </span>
              ))}
            </p>
          )}
          {d.reservations.recent.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left">
                  <tr>
                    {["Código", "Huésped", "Unidad", "Estadía", "Estado"].map((h) => (
                      <th key={h} className="label-mono pb-2 font-normal text-muted-foreground">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.reservations.recent.map((r) => (
                    <tr key={r.code} className="border-t">
                      <td className="py-2 font-mono text-xs">{r.code}</td>
                      <td className="py-2">{r.guest_name ?? "—"}</td>
                      <td className="py-2 text-muted-foreground">{r.unit_name ?? "—"}</td>
                      <td className="py-2 font-mono text-xs tabular-nums whitespace-nowrap">
                        {r.check_in} → {r.check_out}
                      </td>
                      <td className="py-2 text-muted-foreground">{RESERVATION_STATUS_LABELS[r.status] ?? r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ImportedStays rows={imported} />
        </Section>

        <Section title="Salud">
          <EmailHealth health={d.email_health} now={now} />
          <CalendarHealth rows={calendars} now={now} />
          <CalendarAttention rows={attention} now={now} orgId={id} />
        </Section>

        <Section title="Web del cliente" className="lg:col-span-3">
          <WebsiteCard
            orgId={d.org.id}
            slug={d.org.slug}
            url={d.org.website_url}
            status={d.org.website_status}
            note={d.org.website_note}
            checkedAt={d.org.website_checked_at}
            snippet={widget.code}
            whatsappOk={widget.whatsappOk}
            suspended={suspended}
            now={now}
          />
        </Section>

        <Section title={ZONE_MONTH_LABEL} className="lg:col-span-3">
          <ZoneMonthCard
            orgId={d.org.id}
            overview={zoneOverview}
            suspended={suspended}
            globalEnabled={isZoneMonthEnabled()}
            months={zoneMonths(now)}
            now={now}
          />
        </Section>

        <Section title="Alojamiento" className="lg:col-span-2">
          {d.properties.map((p) => (
            <p key={p.id} className="text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted-foreground">
                {" · "}
                {[p.city, p.country].filter(Boolean).join(", ") || "Sin ubicación"}
                {!p.is_active && " · inactiva"}
              </span>
            </p>
          ))}
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {d.units.map((u) => (
              <li key={u.id} className={cn("rounded-xl border p-3 text-sm", !u.is_active && "opacity-60")}>
                <p className="font-medium">
                  {u.name}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    hasta {u.capacity} {u.capacity === 1 ? "persona" : "personas"}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[
                    !u.is_active && "Inactiva",
                    u.has_photo ? "Con foto" : "Sin foto",
                    u.airbnb_configured && "Airbnb",
                    u.booking_configured && "Booking",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Registro">
          {log.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay acciones sobre este cliente.</p>
          ) : (
            <ol className="space-y-3 text-sm">
              {log.map((e) => (
                <li key={e.id}>
                  <p>
                    {ACTION_LABELS[e.action] ?? e.action}
                    {e.target_email && <span className="text-muted-foreground"> · {e.target_email}</span>}
                  </p>
                  {e.reason && <p className="text-muted-foreground">“{e.reason}”</p>}
                  <p className="font-mono text-xs text-muted-foreground">
                    {dateTime(e.created_at)} · {e.actor_email ?? "—"}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <Link href={`/operon/actividad?org=${d.org.id}`} className="mt-3 inline-block text-xs text-muted-foreground hover:text-foreground hover:underline">
            Ver todo el registro
          </Link>
        </Section>
      </div>
    </>
  )
}

function Section({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn("rounded-2xl border bg-card p-5 shadow-sm", className)}>
      <h2 className="label-mono mb-3 text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Figure({ label, value, text }: { label: string; value?: number; text?: string }) {
  return (
    <div>
      <p className="label-mono text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-2xl font-semibold tabular-nums">{text ?? value}</p>
    </div>
  )
}

/**
 * Próximas estadías que llegaron por el calendario de Booking/Airbnb (0048).
 * No son filas de reservations: la plataforma solo comparte las fechas.
 */
function ImportedStays({ rows }: { rows: ImportedStayRow[] }) {
  if (rows.length === 0) return null
  return (
    <div className="mt-5 border-t pt-4">
      <p className="label-mono text-muted-foreground">Próximas por Booking / Airbnb · {rows.length}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Llegan solas por el calendario de cada plataforma. Solo traen las fechas: el nombre del huésped
        está en Booking o Airbnb.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left">
            <tr>
              {["Origen", "Unidad", "Estadía", "Estado"].map((h) => (
                <th key={h} className="label-mono pb-2 font-normal text-muted-foreground">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="py-2">{importedLabel(r.source, nightsBetween(r.desde, r.hasta))}</td>
                <td className="py-2 text-muted-foreground">{r.unit_name}</td>
                <td className="py-2 font-mono text-xs tabular-nums whitespace-nowrap">
                  {r.desde} → {r.hasta}
                </td>
                <td className="py-2 text-muted-foreground">{r.en_duda ? "En duda" : "Bloqueada"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Calendarios de Airbnb/Booking que importa cada unidad (0035). */
function CalendarHealth({ rows, now }: { rows: IcalStatusRow[]; now: number }) {
  if (rows.length === 0) {
    return <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">No tiene calendarios de Airbnb o Booking conectados.</p>
  }
  const problems = rows.filter(isIcalProblem).length
  return (
    <div className="mt-4 space-y-2 border-t pt-3 text-sm">
      <p className="flex items-center gap-2">
        {problems === 0 ? (
          <CircleCheck className="size-4 text-success" />
        ) : (
          <CircleAlert className="size-4 text-destructive" />
        )}
        {problems === 0 ? "Los calendarios sincronizan bien." : "Hay calendarios que no sincronizan."}
      </p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={`${r.unit_id}-${r.source}`}>
            <p>
              {r.unit_name} · {SOURCE_LABELS[r.source]}{" "}
              <span className={cn("text-xs", isIcalProblem(r) ? "text-destructive" : "text-muted-foreground")}>
                {STATE_LABELS[r.state]}
                {r.state === "error" && r.failures > 1 && ` (${r.failures} veces seguidas)`}
              </span>
            </p>
            {r.state === "error" && <p className="text-xs text-muted-foreground">{icalErrorLabel(r.last_error)}</p>}
            {r.last_ok_at && (
              <p className="text-xs text-muted-foreground">Última vez que anduvo: {relative(r.last_ok_at, now)}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Fechas importadas que necesitan una mirada (0043): posibles sobreventas, y
 * fechas que la plataforma dejó de informar y siguen bloqueadas por las dudas.
 */
function CalendarAttention({ rows, now, orgId }: { rows: IcalAttentionRow[]; now: number; orgId: string }) {
  if (rows.length === 0) return null
  const conflicts = rows.filter(isIcalConflict)
  const missing = rows.filter((r) => !isIcalConflict(r))
  const range = (a: string | null, b: string | null) => (a && b ? `${shortDate(a)} → ${shortDate(b)}` : "")
  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-sm">
      {conflicts.length > 0 && (
        <div>
          <p className="flex items-center gap-2 font-medium text-destructive">
            <CircleAlert className="size-4" /> Posible sobreventa
          </p>
          <ul className="mt-1 space-y-1.5">
            {conflicts.map((r) => (
              <li key={`c-${r.unit_id}-${r.source}-${r.desde}-${r.other_desde}`}>
                {r.unit_name}: {SOURCE_LABELS[r.source]} da por ocupado {range(r.desde, r.hasta)} y se pisa con{" "}
                {conflictWith(r)} ({range(r.other_desde, r.other_hasta)}).
                {r.since && <span className="block text-xs text-muted-foreground">Detectado {relative(r.since, now)}. Hay que hablar con el cliente.</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {missing.length > 0 && (
        <div>
          <p className="font-medium">Fechas en duda (siguen bloqueadas)</p>
          <p className="text-xs text-muted-foreground">
            La plataforma dejó de informarlas y siguen bloqueadas por las dudas. Liberá una solo si el
            cliente confirma que esa reserva se canceló.
          </p>
          <ul className="mt-1.5 space-y-2">
            {missing.map((r) => (
              <li key={`m-${r.unit_id}-${r.source}-${r.desde}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div>
                  {r.unit_name} · {SOURCE_LABELS[r.source]} · {range(r.desde, r.hasta)}
                  <span className="block text-xs text-muted-foreground">
                    {missingFate(r, now)}
                    {r.since && ` Falta desde ${relative(r.since, now)}.`}
                  </span>
                </div>
                {r.id && <IcalReleaseButton orgId={orgId} id={r.id} label={`${r.unit_name}, ${range(r.desde, r.hasta)}`} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function EmailHealth({ health, now }: { health: ClientDetail["email_health"]; now: number }) {
  const problems = health.failed_final + health.stuck
  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-center gap-2">
        {problems === 0 ? (
          <CircleCheck className="size-4 text-success" />
        ) : (
          <CircleAlert className="size-4 text-destructive" />
        )}
        {problems === 0 ? "Los mails de reservas salen bien." : "Hay mails de reservas que no salen."}
      </p>
      <ul className="space-y-1 text-muted-foreground">
        <li>{health.sent_30d} enviados en los últimos 30 días</li>
        {health.failed_final > 0 && (
          <li className="text-destructive">{health.failed_final} no se pudieron enviar (se agotaron los reintentos)</li>
        )}
        {health.retrying > 0 && <li>{health.retrying} reintentándose</li>}
        {health.stuck > 0 && <li className="text-destructive">{health.stuck} trabados hace más de una hora</li>}
      </ul>
      {health.last_error && (
        <div className="rounded-lg bg-muted p-2">
          <p className="label-mono text-muted-foreground">
            Último error{health.last_failed_at && ` · ${relative(health.last_failed_at, now)}`}
          </p>
          <p className="mt-1 font-mono text-xs break-words">{health.last_error}</p>
        </div>
      )}
    </div>
  )
}
