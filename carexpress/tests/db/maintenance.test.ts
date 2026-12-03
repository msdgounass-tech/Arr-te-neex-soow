import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { hoursFromNow, makePublishedVehicle, makeUser, setupDatabase } from "./helpers";

let ctx: Awaited<ReturnType<typeof setupDatabase>>;
let GET: (req: Request) => Promise<Response>;
let sql: () => ReturnType<typeof import("../../src/server/db").db>;

before(async () => {
  ctx = await setupDatabase();
  process.env.CRON_SECRET = "secret-de-test-cron-0123456789";
  ({ GET } = await import("../../src/app/api/cron/route"));
  const { db } = await import("../../src/server/db");
  sql = db;
});
after(async () => ctx.teardown());

const call = (auth?: string) => GET(new Request("http://localhost/api/cron", { headers: auth ? { authorization: auth } : {} }));

test("cron : refuse sans le bon secret", async () => {
  assert.equal((await call()).status, 401);
  assert.equal((await call("Bearer mauvais")).status, 401);
  assert.equal((await call("Bearer secret-de-test-cron-012345678")).status, 401);
});

test("cron : démarre et clôture les locations, expire documents et données techniques", async () => {
  const { vehicleId, ownerId } = await makePublishedVehicle();
  const client = await makeUser();
  const bookings = await import("../../src/server/services/bookings");
  const id = await bookings.createBooking(client, bookings.bookingSchema.parse({
    vehicleId, start: hoursFromNow(5), end: hoursFromNow(29), withDriver: true, handover: "pickup", plan: "cash", provider: "cash", acceptTerms: true,
  }));
  // Départ il y a 1 jour sans remise déclarée, retour il y a 2 heures.
  await sql()`update cx.bookings set start_at = now() - interval '26 hours', end_at = now() - interval '2 hours', status = 'confirmed' where id = ${id}`;
  await sql()`update cx.documents set expires_on = current_date - 1 where user_id = ${ownerId} and type = 'id_card'`;
  await sql()`insert into cx.rate_limits(bucket, window_start, hits) values ('test:old', now() - interval '3 days', 5), ('test:new', now(), 1)`;

  const r1 = await call("Bearer secret-de-test-cron-0123456789");
  assert.equal(r1.status, 200);
  const d1 = (await r1.json()).data;
  assert.equal(d1.started, 1);
  assert.ok(d1.documents_expired >= 1);
  const [b1] = await sql()`select status from cx.bookings where id = ${id}`;
  assert.equal(b1.status, "in_progress");
  const rl = await sql()`select bucket from cx.rate_limits where bucket like 'test:%'`;
  assert.deepEqual(rl.map((r) => r.bucket), ["test:new"]);
  const [doc] = await sql()`select status from cx.documents where user_id = ${ownerId} and type = 'id_card'`;
  assert.equal(doc.status, "expired");

  assert.equal(d1.completed, 0, "pas de clôture avant le délai de 24 h après le retour");
  // Second passage : retour il y a plus de 24 h → clôture et notification du client
  await sql()`update cx.bookings set end_at = now() - interval '25 hours' where id = ${id}`;
  const d2 = (await (await call("bearer secret-de-test-cron-0123456789")).json()).data;
  assert.equal(d2.completed, 1);
  const [b2] = await sql()`select status, completed_at from cx.bookings where id = ${id}`;
  assert.equal(b2.status, "completed");
  assert.ok(b2.completed_at);
  const [n] = await sql()`select count(*)::int as n from cx.notifications where user_id = ${client} and type = 'booking_completed'`;
  assert.equal(n.n, 1);
});
