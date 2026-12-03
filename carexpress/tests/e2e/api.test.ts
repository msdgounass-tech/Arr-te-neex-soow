/**
 * API v1 (applications mobiles) : vraies requêtes HTTP contre le serveur lancé.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { BASE, sql, uniqueEmail, uniquePhone } from "./helpers";

after(async () => { await sql.end(); });

async function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function freeDates(vehicleId: string, days: number) {
  for (let offset = 20 + Math.floor(Math.random() * 120); offset < 175; offset += 3) {
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + offset, 9));
    const end = new Date(start.getTime() + days * 86400_000);
    const [r] = await sql`select cx.is_available(${vehicleId}, ${start}, ${end}) as ok`;
    if (r.ok) return { start: start.toISOString(), end: end.toISOString() };
  }
  throw new Error("aucune date libre dans les 6 mois");
}

test("api : connexion par jeton, profil, refus sans jeton ou par cookie seul", async () => {
  await sql`delete from cx.rate_limits`;
  const bad = await call("POST", "/auth/login", { body: { identifier: "client@carexpress.test", password: "mauvais" } });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.error.code, "INVALID_CREDENTIALS");

  const ok = await call("POST", "/auth/login", { body: { identifier: "client@carexpress.test", password: process.env.CX_SEED_PASSWORD || "Demo12345!" } });
  assert.equal(ok.status, 200);
  const { token, user } = ok.json.data;
  assert.ok(token.length >= 20);
  assert.equal(user.email, "client@carexpress.test");
  assert.equal(user.passwordHash, undefined);
  const [s] = await sql`select client from cx.sessions where user_id = ${user.id} order by created_at desc limit 1`;
  assert.equal(s.client, "mobile");

  const me = await call("GET", "/me", { token });
  assert.equal(me.status, 200);
  assert.ok(["approved", "pending", "missing", "rejected", "expired"].includes(me.json.data.verification.identity));
  assert.equal(typeof me.json.data.unread.notifications, "number");

  assert.equal((await call("GET", "/me")).status, 401);
  // Le cookie du site n'est pas accepté par l'API (pas de requête intersite forgée possible)
  assert.equal((await call("GET", "/me", { headers: { cookie: `cx_session=${token}` } })).status, 401);

  const out = await call("POST", "/auth/logout", { token });
  assert.equal(out.status, 200);
  assert.equal((await call("GET", "/me", { token })).status, 401);
});

test("api : recherche, fiche, devis, réservation espèces, détail, annulation, favoris, notifications", async () => {
  await sql`delete from cx.rate_limits`;
  const login = await call("POST", "/auth/login", { body: { identifier: "client@carexpress.test", password: process.env.CX_SEED_PASSWORD || "Demo12345!" } });
  const token = login.json.data.token as string;

  const cities = await call("GET", "/cities");
  assert.ok(cities.json.data.cities.some((c: { slug: string }) => c.slug === "dakar"));

  const search = await call("GET", "/vehicles?city=dakar&mode=driver&sort=price_asc&perPage=5");
  assert.equal(search.status, 200);
  const items = search.json.data.items as { id: string; fromPrice: number; offersWithDriver: boolean }[];
  assert.ok(items.length > 0);
  assert.ok(items.every((v) => v.offersWithDriver));
  assert.deepEqual(items.map((v) => v.fromPrice), [...items.map((v) => v.fromPrice)].sort((a, b) => a - b));
  assert.equal((await call("GET", "/vehicles?category=fusee")).status, 400);

  const [veh] = await sql`select v.id from cx.vehicles v join cx.users o on o.id = v.owner_id
    where v.status = 'published' and v.offers_with_driver and o.email = 'agence@carexpress.test' order by v.created_at limit 1`;
  const detail = await call("GET", `/vehicles/${veh.id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.data.id, veh.id);
  assert.equal(detail.json.data.plateNumber, undefined, "l'immatriculation n'est pas publique");
  assert.equal(detail.json.data.pickupAddress, undefined, "l'adresse exacte n'est pas publique");
  assert.equal((await call("GET", "/vehicles/00000000-0000-0000-0000-000000000000")).status, 404);

  const { start, end } = await freeDates(veh.id, 2);
  const quote = await call("POST", "/quote", { body: { vehicleId: veh.id, start, end, withDriver: true, plan: "cash" } });
  assert.equal(quote.status, 200);
  assert.equal(quote.json.data.available, true);
  const total = quote.json.data.quote.total_amount as number;

  // Sans accepter les conditions : refus
  const noTerms = await call("POST", "/bookings", { token, body: { vehicleId: veh.id, start, end, withDriver: true, plan: "cash", provider: "cash" } });
  assert.equal(noTerms.status, 400);

  const created = await call("POST", "/bookings", { token, body: { vehicleId: veh.id, start, end, withDriver: true, plan: "cash", provider: "cash", acceptTerms: true } });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const bookingId = created.json.data.bookingId as string;
  assert.equal(created.json.data.paymentUrl, null);
  {
    const [b] = await sql`select status, payment_status, total_amount, commission_amount, commission_rate from cx.bookings where id = ${bookingId}`;
    assert.equal(b.status, "confirmed");
    assert.equal(b.payment_status, "cash_pending");
    assert.equal(b.total_amount, total);

    // Double réservation impossible
    const dup = await call("POST", "/bookings", { token, body: { vehicleId: veh.id, start, end, withDriver: true, plan: "cash", provider: "cash", acceptTerms: true } });
    assert.equal(dup.status, 409, JSON.stringify(dup.json));
    assert.equal(dup.json.error.code, "VEHICLE_UNAVAILABLE");

    const list = await call("GET", "/bookings", { token });
    assert.ok(list.json.data.items.some((x: { id: string }) => x.id === bookingId));
    const one = await call("GET", `/bookings/${bookingId}`, { token });
    assert.equal(one.status, 200);
    assert.equal(one.json.data.id, bookingId);

    // Un autre utilisateur ne voit pas la réservation
    const other = await call("POST", "/auth/login", { body: { identifier: "proprio@carexpress.test", password: process.env.CX_SEED_PASSWORD || "Demo12345!" } });
    assert.equal((await call("GET", `/bookings/${bookingId}`, { token: other.json.data.token })).status, 404);
    assert.equal((await call("POST", `/bookings/${bookingId}/cancel`, { token: other.json.data.token, body: { reason: "Essai intrusion" } })).status, 404);

    const cancel = await call("POST", `/bookings/${bookingId}/cancel`, { token, body: { reason: "Changement de programme" } });
    assert.equal(cancel.status, 200, JSON.stringify(cancel.json));
    const [c] = await sql`select status from cx.bookings where id = ${bookingId}`;
    assert.equal(c.status, "cancelled");
  }

  // Favoris
  const [u] = await sql`select id from cx.users where email = 'client@carexpress.test'`;
  await sql`delete from cx.favorites where user_id = ${u.id} and vehicle_id = ${veh.id}`;
  assert.equal((await call("POST", `/favorites/${veh.id}`, { token })).json.data.favorite, true);
  assert.ok((await call("GET", "/favorites", { token })).json.data.items.some((x: { id: string }) => x.id === veh.id));
  assert.equal((await call("POST", `/favorites/${veh.id}`, { token })).json.data.favorite, false);

  // Notifications
  const notes = await call("GET", "/notifications", { token });
  assert.ok(Array.isArray(notes.json.data.items));
  assert.equal((await call("POST", "/notifications", { token, body: {} })).status, 200);
  const [n] = await sql`select count(*)::int as n from cx.notifications where user_id = ${u.id} and read_at is null`;
  assert.equal(n.n, 0);
});

test("api : inscription, codes de vérification, profil", async () => {
  await sql`delete from cx.rate_limits`;
  const email = uniqueEmail("api");
  const body = { fullName: "Awa Ndiaye", email, phone: uniquePhone(), password: "MotDePasse2026", asOwner: false };
  assert.equal((await call("POST", "/auth/register", { body })).json.error.code, "TERMS_REQUIRED");
  const reg = await call("POST", "/auth/register", { body: { ...body, acceptTerms: true } });
  assert.equal(reg.status, 200, JSON.stringify(reg.json));
  const token = reg.json.data.token as string;
  assert.equal(reg.json.data.user.emailVerified, false);
  try {
    for (const purpose of ["email", "phone"] as const) {
      const sent = await call("POST", "/auth/send-code", { token, body: { purpose } });
      assert.equal(sent.status, 200, JSON.stringify(sent.json));
      const code = sent.json.data.devCode as string;
      assert.match(code, /^\d{6}$/, "code exposé uniquement en développement (CX_DEV_EXPOSE_CODES=1)");
      const wrong = await call("POST", "/auth/verify", { token, body: { purpose, code: code === "000000" ? "111111" : "000000" } });
      assert.equal(wrong.status, 400);
      const ok = await call("POST", "/auth/verify", { token, body: { purpose, code } });
      assert.equal(ok.status, 200, JSON.stringify(ok.json));
    }
    const me = await call("GET", "/me", { token });
    assert.equal(me.json.data.user.emailVerified, true);
    assert.equal(me.json.data.user.phoneVerified, true);
  } finally {
    await sql`delete from cx.users where email = ${email}`;
  }
});
