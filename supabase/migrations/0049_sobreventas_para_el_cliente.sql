-- ============================================================
-- 0049 — El cliente ve sus posibles sobreventas
-- ============================================================
-- Las sobreventas (0043) solo se veían en el panel de Operon, y el aviso
-- terminaba en "hay que hablar con el cliente" (Cabañas 4 Elementos,
-- 2026-12-17). El que puede resolverla es el cliente: cancelar de un lado o
-- del otro. Ahora el panel del cliente se lo muestra apenas entra.
--
-- Mismos datos que operon_ical_attention para los choques: fechas, unidad,
-- plataforma y la reserva con la que se pisa. Nada del link ni del huésped de
-- la plataforma. Se resuelve sola en el próximo sync cuando deja de pisarse.
-- ============================================================

create or replace function public.ical_conflicts_for_org(p_org uuid)
returns table (
  id               bigint,
  unit_id          uuid,
  unit_name        text,
  source           text,     -- 'airbnb' | 'booking'
  desde            date,
  hasta            date,     -- día de salida (exclusivo)
  other_kind       text,     -- 'reservation' | 'airbnb' | 'booking'
  other_desde      date,
  other_hasta      date,
  reservation_id   uuid,
  reservation_code text,
  since            timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_member_of(p_org) then raise exception 'FORBIDDEN'; end if;

  return query
  select c.id, c.unit_id, u.name, c.source,
         lower(c.during), upper(c.during),
         c.other_kind, lower(c.other_during), upper(c.other_during),
         c.reservation_id, res.code, c.first_seen_at
    from app_private.ical_sync_conflicts c
    join public.units u on u.id = c.unit_id
    left join public.reservations res on res.id = c.reservation_id
   where c.organization_id = p_org
     and c.resolved_at is null
   order by lower(c.during), u.position, u.name
   limit 50;
end; $$;

revoke execute on function public.ical_conflicts_for_org(uuid) from public, anon;
grant execute on function public.ical_conflicts_for_org(uuid) to authenticated;
