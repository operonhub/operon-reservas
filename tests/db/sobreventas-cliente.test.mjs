/**
 * Migración 0049: el cliente ve sus posibles sobreventas en su panel, sin
 * esperar a que Operon le avise. Contra el esquema real en PGlite.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { createDb, as, attempt } from "./harness.mjs"
import { seed } from "./seed.mjs"

const one = async (db, sql, params) => (await db.query(sql, params)).rows[0]

/** Org A con una reserva web pisada por Booking. */
async function withConflict() {
  const db = await createDb()
  const ids = await seed(db)
  await as(db, "anon")
  const { r: res } = await one(db,
    "select create_public_reservation('alto-cielo', null, $1, '2027-03-10', '2027-03-13', 2, 'Ana', 'ana@e.test', null, null) r", [ids.unit_a])
  await as(db, "postgres")
  await one(db, "select sync_unit_external_blocks($1, $2, 'booking', $3::jsonb, false)",
    [ids.ical_token, ids.unit_a, JSON.stringify([{ uid: "z@b", start_date: "2027-03-08", end_date: "2027-03-12" }])])
  return { db, ids, res }
}

test("cualquier miembro del complejo ve la sobreventa, con la reserva para ir a resolverla", async () => {
  const { db, ids, res } = await withConflict()

  for (const user of ["owner_a", "admin_a", "staff_a"]) {
    await as(db, "authenticated", { uid: ids[user] })
    const { rows } = await attempt(db, "select * from ical_conflicts_for_org($1)", [ids.org_a])
    assert.equal(rows.length, 1, user)
    const [c] = rows
    assert.equal(c.unit_name, "Cabaña A")
    assert.equal(c.source, "booking")
    assert.equal(c.other_kind, "reservation")
    assert.equal(c.reservation_code, res.code)
    await as(db, "postgres")
    const { id } = await one(db, "select id from reservations where code = $1", [res.code])
    assert.equal(c.reservation_id, id)
    assert.ok(c.since)
  }
  await db.close()
})

test("otro complejo y anon no ven las sobreventas ajenas", async () => {
  const { db, ids } = await withConflict()

  await as(db, "authenticated", { uid: ids.owner_b })
  assert.equal((await attempt(db, "select * from ical_conflicts_for_org($1)", [ids.org_a])).error, "FORBIDDEN")
  // Su propio complejo no tiene ninguna.
  assert.equal((await attempt(db, "select * from ical_conflicts_for_org($1)", [ids.org_b])).rows.length, 0)

  await as(db, "anon")
  assert.match((await attempt(db, "select * from ical_conflicts_for_org($1)", [ids.org_a])).error, /permission denied/)
  await db.close()
})

test("cuando deja de pisarse, desaparece del panel del cliente", async () => {
  const { db, ids } = await withConflict()
  await one(db, "select sync_unit_external_blocks($1, $2, 'booking', $3::jsonb, false)",
    [ids.ical_token, ids.unit_a, JSON.stringify([{ uid: "otra@b", start_date: "2027-09-01", end_date: "2027-09-03" }])])

  await as(db, "authenticated", { uid: ids.owner_a })
  assert.equal((await attempt(db, "select * from ical_conflicts_for_org($1)", [ids.org_a])).rows.length, 0)
  await db.close()
})
