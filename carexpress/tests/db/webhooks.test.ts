/**
 * Webhooks de paiement, de bout en bout côté serveur : vraie route HTTP, vraie base, et un FAUX
 * prestataire local (Wave / PayDunya) qui joue le rôle de l'API distante. Aucune transaction réelle.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash, createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { hoursFromNow, makePublishedVehicle, makeUser, setupDatabase } from "./helpers";

type WaveSession = { id: string; amount: string; currency: string; client_reference: string; payment_status: string; checkout_status: string };
const sessions = new Map<string, WaveSession>();
const invoices = new Map<string, { status: string; total_amount: number; payment_id: string }>();
let failNext = false;

const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const send = (code: number, json: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
    if (failNext) { failNext = false; return send(503, { code: "unavailable" }); }
    const url = req.url || "";
    if (req.method === "POST" && url === "/wave/checkout/sessions") {
      if (req.headers.authorization !== "Bearer wave-test-key") return send(401, { code: "unauthorized" });
      const b = JSON.parse(body);
      const s: WaveSession = { id: `cos-${sessions.size + 1}`, amount: b.amount, currency: b.currency, client_reference: b.client_reference, payment_status: "processing", checkout_status: "open" };
      sessions.set(s.id, s);
      return send(200, { ...s, wave_launch_url: `https://pay.wave.example/c/${s.id}` });
    }
    const m = /^\/wave\/checkout\/sessions\/([^/]+)$/.exec(url);
    if (req.method === "GET" && m) return sessions.has(m[1]) ? send(200, sessions.get(m[1])) : send(404, {});
    if (req.method === "POST" && url === "/paydunya/checkout-invoice/create") {
      const b = JSON.parse(body);
      const token = `tok_${invoices.size + 1}`;
      invoices.set(token, { status: "pending", total_amount: b.invoice.total_amount, payment_id: b.custom_data.payment_id });
      return send(200, { response_code: "00", token, response_text: `https://paydunya.example/checkout/${token}` });
    }
    const c = /^\/paydunya\/checkout-invoice\/confirm\/([^/]+)$/.exec(url);
    if (req.method === "GET" && c) {
      const i = invoices.get(c[1]);
      return i ? send(200, { response_code: "00", status: i.status, invoice: { total_amount: i.total_amount, token: c[1] }, custom_data: { payment_id: i.payment_id } }) : send(404, {});
    }
    send(404, {});
  });
});

let ctx: Awaited<ReturnType<typeof setupDatabase>>;
let wave: (req: Request) => Promise<Response>;
let card: (req: Request) => Promise<Response>;
let sql: () => ReturnType<typeof import("../../src/server/db").db>;
let bookings: typeof import("../../src/server/services/bookings");
const WAVE_SECRET = "wave-webhook-secret-test";
const MASTER = "paydunya-master-test";

before(async () => {
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;
  Object.assign(process.env, {
    WAVE_API_KEY: "wave-test-key", WAVE_WEBHOOK_SECRET: WAVE_SECRET, WAVE_API_BASE: `${base}/wave`,
    PAYDUNYA_MASTER_KEY: MASTER, PAYDUNYA_PRIVATE_KEY: "priv", PAYDUNYA_TOKEN: "tok", PAYDUNYA_API_BASE: `${base}/paydunya`,
  });
  ctx = await setupDatabase();
  ({ POST: wave } = await import("../../src/app/api/webhooks/wave/route"));
  ({ POST: card } = await import("../../src/app/api/webhooks/card/route"));
  sql = (await import("../../src/server/db")).db;
  bookings = await import("../../src/server/services/bookings");
});
after(async () => { await ctx.teardown(); mock.close(); });

async function newBooking() {
  const { vehicleId } = await makePublishedVehicle();
  const client = await makeUser();
  const id = await bookings.createBooking(client, bookings.bookingSchema.parse({
    vehicleId, start: hoursFromNow(100), end: hoursFromNow(148), withDriver: true, handover: "pickup", plan: "full", provider: "wave", acceptTerms: true,
  }));
  return { id, client };
}

function waveEvent(eventId: string, s: WaveSession, opts: { secret?: string; ts?: number } = {}) {
  const raw = JSON.stringify({ id: eventId, type: "checkout.session.completed", data: { id: s.id, client_reference: s.client_reference } });
  const t = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", opts.secret ?? WAVE_SECRET).update(t + raw).digest("hex");
  return new Request("http://localhost/api/webhooks/wave", { method: "POST", body: raw, headers: { "wave-signature": `t=${t},v1=${sig}` } });
}
const booking = async (id: string) => (await sql()`select status, payment_status, amount_paid_online from cx.bookings where id = ${id}`)[0];

test("wave : signature exigée, état relu chez Wave, idempotence, erreur temporaire rejouable", async () => {
  const { id, client } = await newBooking();
  const p = await bookings.startPayment(id, client, "wave", "full");
  assert.match(p.url, /^https:\/\/pay\.wave\.example\/c\//);
  const s = [...sessions.values()].find((x) => x.client_reference === p.paymentId)!;

  // Signature invalide, ou trop ancienne : refus, rien n'est enregistré
  assert.equal((await wave(waveEvent("evt_bad", s, { secret: "pirate" }))).status, 401);
  assert.equal((await wave(waveEvent("evt_old", s, { ts: Math.floor(Date.now() / 1000) - 3600 }))).status, 401);

  // Notification signée mais le paiement n'est PAS terminé chez Wave : rien n'est confirmé
  const r0 = await wave(waveEvent("evt_1", s));
  assert.equal(r0.status, 200);
  assert.equal((await booking(id)).status, "pending_payment");

  // Wave injoignable : erreur 500, la clé d'événement est libérée pour être retraitée
  s.payment_status = "succeeded"; s.checkout_status = "complete";
  failNext = true;
  assert.equal((await wave(waveEvent("evt_2", s))).status, 500);
  assert.equal((await booking(id)).status, "pending_payment");

  // Renvoi de la même notification : traitée, paiement confirmé
  assert.equal((await wave(waveEvent("evt_2", s))).status, 200);
  const b = await booking(id);
  assert.equal(b.status, "confirmed");
  assert.equal(b.payment_status, "paid");
  assert.equal(b.amount_paid_online, Number(s.amount));

  // Rejeu : sans effet
  const dup = await (await wave(waveEvent("evt_2", s))).json();
  assert.equal(dup.duplicate, true);
  const [n] = await sql()`select count(*)::int as n from cx.payments where booking_id = ${id} and status = 'succeeded'`;
  assert.equal(n.n, 1);
  const logs = await sql()`select signature_valid from cx.payment_webhooks where provider = 'wave'`;
  assert.ok(logs.some((l) => l.signature_valid === false), "les tentatives invalides sont journalisées");
});

test("wave : montant reçu différent du montant attendu → non confirmé, signalé", async () => {
  const { id, client } = await newBooking();
  const p = await bookings.startPayment(id, client, "wave", "full");
  const s = [...sessions.values()].find((x) => x.client_reference === p.paymentId)!;
  s.payment_status = "succeeded"; s.checkout_status = "complete"; s.amount = "1000";
  assert.equal((await wave(waveEvent("evt_mismatch", s))).status, 200);
  assert.notEqual((await booking(id)).status, "confirmed");
  const [pay] = await sql()`select status from cx.payments where id = ${p.paymentId}`;
  assert.notEqual(pay.status, "succeeded");
});

test("carte (PayDunya) : hash vérifié puis facture relue chez PayDunya", async () => {
  const { id, client } = await newBooking();
  const p = await bookings.startPayment(id, client, "card", "full");
  const token = [...invoices.entries()].find(([, i]) => i.payment_id === p.paymentId)![0];
  const ipn = (hash: string, status = "completed") => new Request("http://localhost/api/webhooks/card", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ "data[hash]": hash, "data[invoice][token]": token, "data[status]": status }).toString(),
  });
  const good = createHash("sha512").update(MASTER).digest("hex");
  assert.equal((await card(ipn("deadbeef"))).status, 401);

  // L'IPN annonce « completed » mais la facture est encore en attente chez PayDunya : non confirmé
  assert.equal((await card(ipn(good))).status, 200);
  assert.equal((await booking(id)).status, "pending_payment");

  invoices.get(token)!.status = "completed";
  assert.equal((await card(ipn(good, "completed_2"))).status, 200);
  const b = await booking(id);
  assert.equal(b.status, "confirmed");
  assert.equal(b.payment_status, "paid");
});
