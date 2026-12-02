import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { hoursFromNow, makePublishedVehicle, makeSuperAdmin, makeUser, setupDatabase, tinyJpeg, tinyPdf, baseVehicle } from "./helpers";

let ctx: Awaited<ReturnType<typeof setupDatabase>>;
let S: {
  db: typeof import("../../src/server/db");
  auth: typeof import("../../src/server/services/auth");
  vehicles: typeof import("../../src/server/services/vehicles");
  bookings: typeof import("../../src/server/services/bookings");
  admin: typeof import("../../src/server/services/admin");
  documents: typeof import("../../src/server/services/documents");
};

before(async () => {
  ctx = await setupDatabase();
  S = {
    db: await import("../../src/server/db"),
    auth: await import("../../src/server/services/auth"),
    vehicles: await import("../../src/server/services/vehicles"),
    bookings: await import("../../src/server/services/bookings"),
    admin: await import("../../src/server/services/admin"),
    documents: await import("../../src/server/services/documents"),
  };
});
after(async () => ctx.teardown());

const sql = () => S.db.db();
const code = (e: unknown) => (e as { code?: string }).code;

async function book(clientId: string, vehicleId: string, over: Partial<import("../../src/server/services/bookings").BookingInput> = {}) {
  return S.bookings.createBooking(
    clientId,
    S.bookings.bookingSchema.parse({
      vehicleId, start: hoursFromNow(5), end: hoursFromNow(5 + 24), withDriver: true, handover: "pickup",
      plan: "cash", provider: "cash", acceptTerms: true, ...over,
    }),
  );
}
const booking = async (id: string) => (await sql()`select * from cx.bookings where id = ${id}`)[0];

describe("Authentification", () => {
  test("inscription, codes de vérification e-mail et téléphone", async () => {
    const id = await S.auth.register(S.auth.registerSchema.parse({ fullName: "Awa Ndiaye", email: "awa@test.sn", phone: "77 555 12 34", password: "Dakar2026abc" }));
    const [u] = await sql()`select phone, email_verified_at from cx.users where id = ${id}`;
    assert.equal(u.phone, "+221775551234");
    assert.equal(u.email_verified_at, null);
    const r = await S.auth.issueCode(id, "email");
    assert.match(r.devCode!, /^\d{6}$/);
    await assert.rejects(S.auth.verifyCode(id, "email", "000000".replace(/./g, (c, i) => (r.devCode![i] === "0" ? "1" : "0"))), (e) => code(e) === "CODE_INVALID");
    await S.auth.verifyCode(id, "email", r.devCode!);
    const p = await S.auth.issueCode(id, "phone");
    await S.auth.verifyCode(id, "phone", p.devCode!);
    const me = await S.auth.getUserById(id);
    assert.ok(me?.emailVerified && me.phoneVerified);
    // L'outbox trace les envois non configurés comme « skipped » (rien n'est prétendu envoyé)
    const out = await sql()`select status from cx.outbox where user_id = ${id}`;
    assert.ok(out.length >= 2 && out.every((o) => o.status === "skipped"));
  });

  test("doublons refusés, connexion par e-mail ou téléphone, verrouillage après 5 échecs", async () => {
    await assert.rejects(
      S.auth.register(S.auth.registerSchema.parse({ fullName: "Autre", email: "awa@test.sn", phone: "771112233", password: "Dakar2026abc" })),
      (e) => code(e) === "EMAIL_TAKEN",
    );
    const id = await S.auth.login({ identifier: "+221 77 555 12 34", password: "Dakar2026abc" });
    const token = await S.auth.createSession(id, "web");
    assert.equal((await S.auth.userFromToken(token))?.id, id);
    await S.auth.revokeSession(token);
    assert.equal(await S.auth.userFromToken(token), null);
    for (let i = 0; i < 5; i++) await assert.rejects(S.auth.login({ identifier: "awa@test.sn", password: "mauvais" }), (e) => code(e) === "INVALID_CREDENTIALS");
    await assert.rejects(S.auth.login({ identifier: "awa@test.sn", password: "Dakar2026abc" }), (e) => code(e) === "ACCOUNT_LOCKED");
  });

  test("réinitialisation du mot de passe : révoque les sessions", async () => {
    const id = await makeUser();
    const [u] = await sql()`select email::text as email from cx.users where id = ${id}`;
    const token = await S.auth.createSession(id, "mobile");
    const r = await S.auth.requestPasswordReset(u.email);
    await S.auth.resetPassword(u.email, (r as { devCode: string }).devCode, "NouveauMdp2026");
    assert.equal(await S.auth.userFromToken(token), null);
    assert.equal(await S.auth.login({ identifier: u.email, password: "NouveauMdp2026" }), id);
    assert.deepEqual(await S.auth.requestPasswordReset("inconnu@test.sn"), {});
  });
});

describe("Annonces et vérifications", () => {
  test("publication : contrôles avant soumission puis validation admin avec documents approuvés", async () => {
    const owner = await makeUser({ owner: true });
    const client = await makeUser();
    const [dakar] = await sql()`select id from cx.cities where slug = 'dakar'`;
    await assert.rejects(S.vehicles.createVehicle(client, S.vehicles.vehicleSchema.parse(baseVehicle(dakar.id))), (e) => code(e) === "OWNER_REQUIRED");
    const vid = await S.vehicles.createVehicle(owner, S.vehicles.vehicleSchema.parse(baseVehicle(dakar.id)));
    await assert.rejects(S.vehicles.submitForReview(owner, vid), (e: unknown) => {
      const d = (e as { detail: string }).detail;
      return code(e) === "PUBLICATION_REQUIREMENTS" && d.includes("photos_min_3") && d.includes("owner_identity") && d.includes("vehicle_registration");
    });
    for (let i = 0; i < 3; i++) await S.vehicles.addPhoto(owner, vid, tinyJpeg());
    await assert.rejects(S.vehicles.addPhoto(owner, vid, tinyPdf()), (e) => code(e) === "FILE_TYPE");
    await S.documents.uploadDocument(owner, "id_card", tinyPdf());
    for (const t of ["vehicle_registration", "technical_inspection", "vehicle_insurance"] as const) await S.documents.uploadDocument(owner, t, tinyPdf(), vid);
    await S.vehicles.submitForReview(owner, vid);
    const admin = await makeSuperAdmin();
    await assert.rejects(S.admin.approveVehicle(admin, vid), (e) => code(e) === "PUBLICATION_REQUIREMENTS");
    const docs = await sql()`select id from cx.documents where user_id = ${owner}`;
    for (const d of docs) await S.admin.reviewDocument(admin, d.id, { decision: "approved" });
    await S.admin.approveVehicle(admin, vid);
    assert.equal((await sql()`select status from cx.vehicles where id = ${vid}`)[0].status, "published");

    // Une modification d'identité renvoie l'annonce en validation
    const input = S.vehicles.vehicleSchema.parse({ ...baseVehicle(dakar.id), plateNumber: "DK-9999-ZZ" });
    await S.vehicles.updateVehicle(owner, vid, input);
    assert.equal((await sql()`select status from cx.vehicles where id = ${vid}`)[0].status, "pending_review");
    // Un administrateur sans la permission « vehicles » est refusé
    const limited = await makeUser();
    await sql()`insert into cx.admin_members(user_id, permissions) values (${limited}, ${["support"]})`;
    await assert.rejects(S.admin.approveVehicle(limited, vid), (e) => code(e) === "FORBIDDEN");
  });

  test("recherche : filtres, disponibilité et tri", async () => {
    const { vehicleId, cityId } = await makePublishedVehicle({ category: "suv", priceSelfDrive: 40000, priceWithDriver: 55000, title: "Hyundai Tucson SUV" });
    const r = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ city: "dakar", category: "suv", mode: "self", maxPrice: "45000" }));
    assert.ok(r.items.some((v) => v.id === vehicleId));
    const r2 = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ category: "suv", mode: "self", maxPrice: "30000" }));
    assert.ok(!r2.items.some((v) => v.id === vehicleId));
    const near = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ lat: "14.69", lng: "-17.45", radius: "10", sort: "distance" }));
    assert.ok(near.items.some((v) => v.id === vehicleId && v.distanceKm !== null && v.distanceKm < 10));
    const far = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ lat: "16.02", lng: "-16.49", radius: "10" }));
    assert.ok(!far.items.some((v) => v.id === vehicleId));
    void cityId;
    // Dates bloquées par le propriétaire : le véhicule disparaît de la recherche sur la période
    const owner = (await sql()`select owner_id from cx.vehicles where id = ${vehicleId}`)[0].owner_id;
    await S.vehicles.addBlock(owner, vehicleId, new Date(hoursFromNow(48)), new Date(hoursFromNow(96)), "entretien");
    const period = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ start: hoursFromNow(50), end: hoursFromNow(80) }));
    assert.ok(!period.items.some((v) => v.id === vehicleId));
    const period2 = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ start: hoursFromNow(100), end: hoursFromNow(130) }));
    assert.ok(period2.items.some((v) => v.id === vehicleId));
  });
});

describe("Devis et commission", () => {
  test("exemple du cahier des charges : 50 000 FCFA → commission 5 000, propriétaire 45 000", async () => {
    const { vehicleId } = await makePublishedVehicle();
    const q = await S.bookings.getQuote(S.bookings.quoteSchema.parse({ vehicleId, start: hoursFromNow(5), end: hoursFromNow(29), withDriver: false }));
    assert.equal(q.days, 1);
    assert.equal(q.total_amount, 50000);
    assert.equal(q.commission_amount, 5000);
    assert.equal(q.owner_amount, 45000);
  });

  test("remise hebdomadaire, livraison hors base de commission puis incluse si configurée", async () => {
    const { vehicleId, ownerId, adminId, cityId } = await makePublishedVehicle();
    const [z] = await sql()`insert into cx.owner_delivery_zones(owner_id, city_id, fee) values (${ownerId}, ${cityId}, 5000) returning id`;
    const input = { vehicleId, start: hoursFromNow(5), end: hoursFromNow(5 + 7 * 24), withDriver: false, handover: "delivery", deliveryZoneId: z.id };
    const q = await S.bookings.getQuote(S.bookings.quoteSchema.parse(input));
    assert.equal(q.days, 7);
    assert.equal(q.rental_amount, 350000);
    assert.equal(q.discount_amount, 35000);
    assert.equal(q.delivery_fee, 5000);
    assert.equal(q.total_amount, 320000);
    assert.equal(q.commission_amount, 31500); // 10 % de 315 000 (livraison exclue)
    await S.admin.updateSetting(adminId, "commission", { rate: 0.1, include_delivery: true, include_insurance: false, include_security_deposit: false });
    const q2 = await S.bookings.getQuote(S.bookings.quoteSchema.parse(input));
    assert.equal(q2.commission_amount, 32000);
    await S.admin.updateSetting(adminId, "commission", { rate: 0.1, include_delivery: false, include_insurance: false, include_security_deposit: false });
    // Acompte : 30 % du total, au moins la commission et le minimum configuré
    const q3 = await S.bookings.getQuote(S.bookings.quoteSchema.parse({ ...input, plan: "deposit" }));
    assert.equal(q3.amount_due_now, 96000);
    assert.equal(q3.balance_after_deposit, 224000);
  });
});

describe("Réservations", () => {
  test("espèces : statut distinct, double réservation impossible même en parallèle", async () => {
    const { vehicleId } = await makePublishedVehicle();
    const c1 = await makeUser(), c2 = await makeUser(), c3 = await makeUser();
    const results = await Promise.allSettled([book(c1, vehicleId), book(c2, vehicleId), book(c3, vehicleId)]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    assert.equal(ok.length, 1);
    assert.ok(ko.every((r) => code(r.reason) === "VEHICLE_UNAVAILABLE"));
    const b = await booking((ok[0] as PromiseFulfilledResult<string>).value);
    assert.equal(b.status, "confirmed");
    assert.equal(b.payment_status, "cash_pending");
    assert.equal(b.amount_due_now, 0);
    assert.equal(b.commission_amount, 6500);
  });

  test("conditions refusées, contacts non vérifiés et propre véhicule refusés", async () => {
    const { vehicleId, ownerId } = await makePublishedVehicle();
    const c = await makeUser();
    await assert.rejects(book(c, vehicleId, { acceptTerms: false }), (e) => code(e) === "TERMS_NOT_ACCEPTED");
    const unverified = await makeUser({ verified: false });
    await assert.rejects(book(unverified, vehicleId), (e) => code(e) === "CONTACT_NOT_VERIFIED");
    await assert.rejects(book(ownerId, vehicleId), (e) => code(e) === "OWN_VEHICLE");
    await assert.rejects(book(c, vehicleId, { start: hoursFromNow(1), end: hoursFromNow(30) }), (e) => code(e) === "START_TOO_SOON");
  });

  test("sans chauffeur : identité, permis et âge vérifiés", async () => {
    const { vehicleId, adminId } = await makePublishedVehicle();
    const c = await makeUser();
    await assert.rejects(book(c, vehicleId, { withDriver: false }), (e: unknown) => code(e) === "SELF_DRIVE_REQUIREMENTS" && String((e as { detail: string }).detail).includes("driver_license"));
    const idDoc = await S.documents.uploadDocument(c, "passport", tinyPdf());
    const lic = await S.documents.uploadDocument(c, "driver_license", tinyPdf());
    await S.admin.reviewDocument(adminId, idDoc, { decision: "approved" });
    await S.admin.reviewDocument(adminId, lic, { decision: "approved", issuedOn: new Date().toISOString().slice(0, 10) });
    await assert.rejects(book(c, vehicleId, { withDriver: false }), (e: unknown) => String((e as { detail: string }).detail).includes("license_too_recent"));
    await S.admin.reviewDocument(adminId, lic, { decision: "approved", issuedOn: "2015-01-01" });
    const id = await book(c, vehicleId, { withDriver: false });
    assert.equal((await booking(id)).with_driver, false);
  });

  test("abus : nombre limité de réservations en espèces non réglées", async () => {
    const c = await makeUser();
    const v1 = await makePublishedVehicle(), v2 = await makePublishedVehicle(), v3 = await makePublishedVehicle();
    await book(c, v1.vehicleId);
    await book(c, v2.vehicleId);
    await assert.rejects(book(c, v3.vehicleId), (e) => code(e) === "TOO_MANY_CASH");
  });
});

describe("Paiements en ligne", () => {
  async function onlineBooking(plan: "full" | "deposit" = "full") {
    const { vehicleId, ownerId, adminId } = await makePublishedVehicle();
    const c = await makeUser();
    process.env.WAVE_API_KEY = "test"; // seul le contrôle de configuration est concerné ; aucun appel réseau dans ces tests
    const id = await S.db.db()`select cx.create_booking(${c}, ${vehicleId}, ${hoursFromNow(100)}, ${hoursFromNow(148)}, true, 'pickup', null, null, null, null, ${plan}, true) as id`.then((r) => r[0].id as string);
    return { id, c, vehicleId, ownerId, adminId };
  }
  const start = async (id: string, c: string, kind: "full" | "deposit" | "balance" = "full") =>
    (await sql()`select (p).* from (select cx.start_payment(${id}, ${c}, 'wave', ${kind}) as p) s`)[0];

  test("paiement intégral confirmé, notification rejouée sans effet, doublon signalé", async () => {
    const { id, c } = await onlineBooking();
    const b0 = await booking(id);
    assert.equal(b0.status, "pending_payment");
    assert.ok(b0.hold_expires_at);
    const p = await start(id, c);
    const p2 = await start(id, c);
    assert.equal(p2.id, p.id); // paiement en attente réutilisé (idempotence)
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "wave_1", amount: 130000, raw: {} }), "succeeded");
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "wave_1", amount: 130000, raw: {} }), "already_succeeded");
    // un échec tardif ne rétrograde jamais un paiement réussi
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p.id, success: false, providerRef: "wave_1", amount: null, raw: {} }), "already_succeeded");
    const b = await booking(id);
    assert.equal(b.status, "confirmed");
    assert.equal(b.payment_status, "paid");
    assert.equal(b.amount_paid_online, 130000);
    // Un second paiement encaissé pour la même réservation est signalé pour remboursement
    const [dup] = await sql()`insert into cx.payments(booking_id, provider, kind, amount, idempotency_key) values (${id}, 'card', 'full', 130000, 'dup-test') returning id`;
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: dup.id, success: true, providerRef: "pd_1", amount: 130000, raw: {} }), "duplicate_flagged");
    assert.equal((await booking(id)).amount_paid_online, 130000);
    const refunds = await sql()`select amount, reason from cx.refunds where booking_id = ${id}`;
    assert.deepEqual(refunds.map((r) => r.reason), ["duplicate_payment"]);
  });

  test("montant incohérent refusé ; échec puis nouvelle tentative", async () => {
    const { id, c } = await onlineBooking();
    const p = await start(id, c);
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "w", amount: 1000, raw: {} }), "amount_mismatch");
    assert.equal((await booking(id)).payment_status, "unpaid");
    const p2 = await start(id, c);
    assert.notEqual(p2.id, p.id);
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p2.id, success: false, providerRef: "w2", amount: null, raw: {}, failure: "insufficient_funds" }), "failed_recorded");
    const p3 = await start(id, c);
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p3.id, success: true, providerRef: "w3", amount: 130000, raw: {} }), "succeeded");
    assert.equal((await booking(id)).status, "confirmed");
  });

  test("acompte puis solde", async () => {
    const { id, c, ownerId } = await onlineBooking("deposit");
    const b0 = await booking(id);
    assert.equal(b0.amount_due_now, 39000); // 30 % de 130 000
    const p = await start(id, c, "deposit");
    await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "d1", amount: 39000, raw: {} });
    assert.equal((await booking(id)).payment_status, "deposit_paid");
    const bal = await start(id, c, "balance");
    assert.equal(bal.amount, 91000);
    await S.bookings.recordPaymentResult({ paymentId: bal.id, success: true, providerRef: "d2", amount: 91000, raw: {} });
    const b = await booking(id);
    assert.equal(b.payment_status, "paid");
    assert.equal(b.amount_paid_online, 130000);
    void ownerId;
  });

  test("expiration du délai de paiement : dates libérées, paiement tardif re-bloque si possible", async () => {
    const { id, c, vehicleId } = await onlineBooking();
    const p = await start(id, c);
    await sql()`update cx.bookings set hold_expires_at = now() - interval '1 minute' where id = ${id}`;
    await sql()`select cx.expire_holds()`;
    assert.equal((await booking(id)).status, "expired");
    assert.equal((await sql()`select count(*)::int as n from cx.vehicle_calendar where booking_id = ${id}`)[0].n, 0);
    const [p2] = await sql()`insert into cx.payments(booking_id, provider, kind, amount, idempotency_key, status) values (${id}, 'wave', 'full', 130000, 'late', 'pending') returning id`;
    void p;
    assert.equal(await S.bookings.recordPaymentResult({ paymentId: p2.id, success: true, providerRef: "late1", amount: 130000, raw: {} }), "succeeded");
    assert.equal((await booking(id)).status, "confirmed");
    void vehicleId;
  });
});

describe("Annulations et remboursements", () => {
  test("politique modérée : 100 % plus de 72 h avant ; commission ramenée à zéro", async () => {
    const { vehicleId } = await makePublishedVehicle();
    const c = await makeUser();
    process.env.WAVE_API_KEY = "test";
    const id = (await sql()`select cx.create_booking(${c}, ${vehicleId}, ${hoursFromNow(100)}, ${hoursFromNow(124)}, true, 'pickup', null, null, null, null, 'full', true) as id`)[0].id;
    const p = (await sql()`select (p).* from (select cx.start_payment(${id}, ${c}, 'wave', 'full') as p) s`)[0];
    await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "c1", amount: 65000, raw: {} });
    await assert.rejects(S.bookings.cancelBooking(id, c, "client", ""), (e) => code(e) === "REASON_REQUIRED");
    const r = (await S.bookings.cancelBooking(id, c, "client", "Changement de programme")) as { refund_amount: number; refund_pct: number };
    assert.equal(r.refund_pct, 100);
    assert.equal(r.refund_amount, 65000);
    const b = await booking(id);
    assert.equal(b.status, "cancelled");
    assert.equal(b.commission_amount, 0);
    assert.ok(b.cancellation_policy.slug === "moderate");
    const [refund] = await sql()`select * from cx.refunds where booking_id = ${id}`;
    assert.equal(refund.amount, 65000);
    const admin = await makeSuperAdmin();
    await assert.rejects(S.admin.processRefund(admin, refund.id, true, ""), (e) => code(e) === "REFERENCE_REQUIRED");
    await S.admin.processRefund(admin, refund.id, true, "WAVE-RF-001");
    assert.equal((await booking(id)).payment_status, "refunded");
    // Les dates sont de nouveau disponibles
    assert.ok((await sql()`select cx.is_available(${vehicleId}, ${hoursFromNow(100)}, ${hoursFromNow(124)}) as a`)[0].a);
  });

  test("politique modérée : 50 % entre 24 h et 72 h ; commission sur la part conservée", async () => {
    const { vehicleId } = await makePublishedVehicle();
    const c = await makeUser();
    const id = (await sql()`select cx.create_booking(${c}, ${vehicleId}, ${hoursFromNow(48)}, ${hoursFromNow(72)}, true, 'pickup', null, null, null, null, 'full', true) as id`)[0].id;
    const p = (await sql()`select (p).* from (select cx.start_payment(${id}, ${c}, 'wave', 'full') as p) s`)[0];
    await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "c2", amount: 65000, raw: {} });
    const r = (await S.bookings.cancelBooking(id, c, "client", "Imprévu")) as { refund_amount: number };
    assert.equal(r.refund_amount, 32500);
    const b = await booking(id);
    assert.equal(b.commission_amount, 3250);
    assert.equal(b.owner_amount, 29250);
  });

  test("annulation par le propriétaire : remboursement intégral", async () => {
    const { vehicleId, ownerId } = await makePublishedVehicle();
    const c = await makeUser();
    const id = (await sql()`select cx.create_booking(${c}, ${vehicleId}, ${hoursFromNow(10)}, ${hoursFromNow(34)}, true, 'pickup', null, null, null, null, 'full', true) as id`)[0].id;
    const p = (await sql()`select (p).* from (select cx.start_payment(${id}, ${c}, 'wave', 'full') as p) s`)[0];
    await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "c3", amount: 65000, raw: {} });
    const r = (await S.bookings.cancelBooking(id, ownerId, "owner", "Véhicule en panne")) as { refund_amount: number };
    assert.equal(r.refund_amount, 65000);
  });
});

describe("Commissions, espèces et versements", () => {
  test("location payée en ligne : solde propriétaire, versement manuel contrôlé", async () => {
    const { vehicleId, ownerId, adminId } = await makePublishedVehicle();
    const c = await makeUser();
    const bid = (await sql()`select cx.create_booking(${c}, ${vehicleId}, ${hoursFromNow(3)}, ${hoursFromNow(27)}, true, 'pickup', null, null, null, null, 'full', true) as id`)[0].id;
    const p = (await sql()`select (p).* from (select cx.start_payment(${bid}, ${c}, 'wave', 'full') as p) s`)[0];
    await S.bookings.recordPaymentResult({ paymentId: p.id, success: true, providerRef: "l1", amount: 65000, raw: {} });
    let bal = (await sql()`select cx.owner_balance(${ownerId}) as b`)[0].b;
    assert.equal(bal.available, 0);
    assert.equal(bal.upcoming, 58500);
    await S.bookings.markPickedUp(bid, ownerId);
    await S.bookings.markReturned(bid, ownerId);
    bal = (await sql()`select cx.owner_balance(${ownerId}) as b`)[0].b;
    assert.equal(bal.available, 58500);
    const today = new Date().toISOString().slice(0, 10);
    await assert.rejects(
      S.admin.recordSettlement(adminId, { ownerId, direction: "to_owner", method: "wave", reference: "TX-1", date: today, items: [{ bookingId: bid, amount: 60000 }] }),
      (e) => code(e) === "AMOUNT_EXCEEDS_BALANCE",
    );
    await S.admin.recordSettlement(adminId, { ownerId, direction: "to_owner", method: "wave", reference: "TX-1", date: today, items: [{ bookingId: bid, amount: 58500 }] });
    bal = (await sql()`select cx.owner_balance(${ownerId}) as b`)[0].b;
    assert.equal(bal.available, 0);
    assert.equal(bal.paid_out, 58500);
    // Pas de double versement
    await assert.rejects(
      S.admin.recordSettlement(adminId, { ownerId, direction: "to_owner", method: "wave", reference: "TX-2", date: today, items: [{ bookingId: bid, amount: 1 }] }),
      (e) => code(e) === "AMOUNT_EXCEEDS_BALANCE",
    );
    const audit = await sql()`select action from cx.audit_log where action like 'settlement.%'`;
    assert.ok(audit.length >= 1);
  });

  test("espèces : déclaration du propriétaire, commission due puis encaissée", async () => {
    const { vehicleId, ownerId, adminId } = await makePublishedVehicle();
    const c = await makeUser();
    const id = await book(c, vehicleId, { start: hoursFromNow(3), end: hoursFromNow(27) });
    await assert.rejects(S.bookings.declareCash(id, ownerId, 999999), (e) => code(e) === "INVALID_AMOUNT");
    await S.bookings.declareCash(id, ownerId, 65000);
    assert.equal((await booking(id)).payment_status, "cash_declared");
    await S.bookings.markPickedUp(id, ownerId);
    await S.bookings.markReturned(id, ownerId);
    let bal = (await sql()`select cx.owner_balance(${ownerId}) as b`)[0].b;
    assert.equal(bal.commission_due, 6500);
    const stats = (await sql()`select cx.platform_stats() as s`)[0].s;
    assert.ok(stats.commissions_unpaid >= 6500);
    await S.admin.recordSettlement(adminId, {
      ownerId, direction: "from_owner", method: "orange_money", reference: "OM-77", date: new Date().toISOString().slice(0, 10), items: [{ bookingId: id, amount: 6500 }],
    });
    bal = (await sql()`select cx.owner_balance(${ownerId}) as b`)[0].b;
    assert.equal(bal.commission_due, 0);
    assert.equal(bal.commission_paid_by_owner, 6500);
  });
});

describe("Avis", () => {
  test("avis uniquement après la location, note moyenne recalculée, modération", async () => {
    const { vehicleId, ownerId, adminId } = await makePublishedVehicle();
    const c = await makeUser();
    const id = await book(c, vehicleId, { start: hoursFromNow(3), end: hoursFromNow(27) });
    await assert.rejects(sql()`select cx.create_review(${id}, ${c}, 5, 'Top')`, (e: unknown) => String((e as Error).message).includes("REVIEW_NOT_ALLOWED"));
    await S.bookings.markPickedUp(id, ownerId);
    await S.bookings.markReturned(id, ownerId);
    const [r] = await sql()`select cx.create_review(${id}, ${c}, 4, 'Très bien') as id`;
    let [v] = await sql()`select rating_avg, rating_count from cx.vehicles where id = ${vehicleId}`;
    assert.equal(Number(v.rating_avg), 4);
    assert.equal(v.rating_count, 1);
    await S.admin.moderateReview(adminId, r.id, "hidden", "test");
    [v] = await sql()`select rating_avg, rating_count from cx.vehicles where id = ${vehicleId}`;
    assert.equal(v.rating_count, 0);
  });
});

describe("Administration", () => {
  test("suspension : sessions révoquées, annonces masquées ; dernier super-admin protégé", async () => {
    const { vehicleId, ownerId, adminId } = await makePublishedVehicle();
    const token = await S.auth.createSession(ownerId, "web");
    await S.admin.setUserStatus(adminId, ownerId, "suspended", "Fraude présumée");
    assert.equal(await S.auth.userFromToken(token), null);
    const r = await S.vehicles.searchVehicles(S.vehicles.searchSchema.parse({ perPage: 48 }));
    assert.ok(!r.items.some((v) => v.id === vehicleId));
    await assert.rejects(S.auth.login({ identifier: (await sql()`select email::text as e from cx.users where id = ${ownerId}`)[0].e, password: "MotDePasse123" }), (e) => code(e) === "ACCOUNT_SUSPENDED");
    await assert.rejects(S.admin.setUserStatus(adminId, adminId, "suspended", "x"), (e) => code(e) === "SELF_ACTION");
    const stats = (await sql()`select cx.platform_stats() as s`)[0].s;
    assert.ok(stats.owners >= 1 && stats.vehicles >= 1);
  });

  test("assurance partenaire : jamais active sans contrat confirmé", async () => {
    const admin = await makeSuperAdmin();
    await assert.rejects(
      S.admin.savePartner(admin, null, { name: "Assureur X", contractConfirmed: false, dailyPremium: 3000, active: true }),
      (e) => code(e) === "PARTNER_CONTRACT_REQUIRED",
    );
    await assert.rejects(sql()`insert into cx.insurance_partners(name, active, contract_confirmed) values ('Y', true, false)`);
    const id = await S.admin.savePartner(admin, null, { name: "Assureur X", contractConfirmed: false, dailyPremium: 3000, active: false });
    assert.ok(id > 0);
  });
});
