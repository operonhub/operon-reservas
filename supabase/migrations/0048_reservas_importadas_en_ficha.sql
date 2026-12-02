-- ============================================================
-- 0048 — Reservas de Booking/Airbnb en la ficha del cliente (Operon)
-- ============================================================
-- La lista "Uso" de la ficha solo lee public.reservations. Lo que llega por
-- iCal vive en unit_occupancy como bloque con external_source, así que una
-- reserva de Booking en enero no aparecía en ningún listado y parecía que el
-- sync no andaba (Cabañas 4 Elementos, 2026-12-02).
--
-- Función aparte (no se toca operon_client_detail): solo fechas, unidad y
-- plataforma. La plataforma no comparte huésped ni montos, y el link (con su
-- token) nunca sale de la base.
-- ============================================================

create or replace function public.operon_imported_stays(p_org uuid)
returns table (
  id        uuid,
  unit_id   uuid,
  unit_name text,
  source    text,
  desde     date,
  hasta     date,   -- día de salida (exclusivo), igual que check_out
  en_duda   boolean -- la plataforma dejó de informarla y sigue bloqueada por las dudas
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_platform_admin() then raise exception 'FORBIDDEN'; end if;

  return query
  select oc.id, u.id, u.name, oc.external_source,
         lower(oc.during), upper(oc.during),
         (coalesce(oc.missing_count, 0) > 0 or oc.hold_until is not null)
    from public.unit_occupancy oc
    join public.units u on u.id = oc.unit_id
   where oc.organization_id = p_org
     and oc.kind = 'block'
     and oc.external_source is not null
     and upper(oc.during) > current_date
   order by lower(oc.during), u.position, u.name
   limit 100;
end; $$;

revoke execute on function public.operon_imported_stays(uuid) from public, anon;
grant execute on function public.operon_imported_stays(uuid) to authenticated;
