/**
 * Banc d'essai : chaque fichier de test crée une base PostgreSQL vierge,
 * y applique les VRAIES migrations, puis appelle les VRAIS services.
 * Variable : TEST_PG_ADMIN_URL (par défaut postgres://cx_dev:cxdev@localhost:5432/postgres).
 */
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "../../scripts/migrate";

const ADMIN_URL = process.env.TEST_PG_ADMIN_URL || "postgres://cx_dev:cxdev@localhost:5432/postgres";

export async function setupDatabase() {
  const name = `cx_test_${randomBytes(4).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const url = ADMIN_URL.replace(/\/[^/]*$/, `/${name}`);
  await migrate(url, join(process.cwd(), "db", "migrations"), () => {});
  process.env.DATABASE_URL = url;
  process.env.CX_DEV_EXPOSE_CODES = "1";
  process.env.STORAGE_DRIVER = "local";
  process.env.STORAGE_LOCAL_DIR = mkdtempSync(join(tmpdir(), "cx-storage-"));
  return {
    url,
    async teardown() {
      const { db } = await import("../../src/server/db");
      await db().end();
      const a = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
      await a.unsafe(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

/** Plus petit JPEG reconnu par la vérification de signature. */
export const tinyJpeg = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])], "p.jpg", { type: "image/jpeg" });
export const tinyPdf = () => new File([new TextEncoder().encode("%PDF-1.4\n%test document\n%%EOF")], "d.pdf", { type: "application/pdf" });

// Origine de temps unique (minute pleine) : départ et retour calculés séparément ne doivent pas
// différer de quelques millisecondes, sinon une location de 7 jours compterait 8 jours.
const T0 = Math.ceil(Date.now() / 60_000) * 60_000;
export const hoursFromNow = (h: number) => new Date(T0 + h * 3600_000).toISOString();

let seq = 0;
export async function makeUser(opts: { owner?: boolean; verified?: boolean; ownerType?: "individual" | "agency" | "company" } = {}) {
  const auth = await import("../../src/server/services/auth");
  const n = ++seq;
  const phone = `+22177${String(1000000 + n * 7919).slice(-7)}`;
  const id = await auth.register(
    auth.registerSchema.parse({
      fullName: `Utilisateur ${n}`,
      email: `u${n}.${randomBytes(3).toString("hex")}@test.sn`,
      phone,
      password: "MotDePasse123",
      asOwner: !!opts.owner,
      ownerType: opts.owner ? opts.ownerType || "individual" : undefined,
      companyName: opts.ownerType && opts.ownerType !== "individual" ? "Agence Test" : undefined,
    }),
  );
  if (opts.verified !== false) {
    const { db } = await import("../../src/server/db");
    await db()`update cx.users set email_verified_at = now(), phone_verified_at = now(), birth_date = '1990-01-01' where id = ${id}`;
  }
  return id;
}

export async function makeSuperAdmin() {
  const id = await makeUser();
  const { db } = await import("../../src/server/db");
  await db()`insert into cx.admin_members(user_id, is_super) values (${id}, true)`;
  return id;
}

export const baseVehicle = (cityId: number, over: Record<string, unknown> = {}) => ({
  title: "Toyota Corolla 2022 automatique",
  make: "Toyota",
  model: "Corolla",
  year: 2022,
  category: "berline",
  transmission: "automatic",
  fuel: "petrol",
  seats: 5,
  doors: 4,
  luggage: 3,
  plateNumber: "DK-1234-AB",
  description: "Berline confortable, climatisée, entretenue chez le concessionnaire. Idéale pour Dakar et les trajets longs.",
  features: ["air_conditioning", "bluetooth"],
  cityId,
  pickupAddress: "Rue 10, Point E, Dakar",
  offersSelfDrive: true,
  offersWithDriver: true,
  priceSelfDrive: 50000,
  priceWithDriver: 65000,
  weeklyDiscountPct: 10,
  monthlyDiscountPct: 20,
  securityDeposit: 200000,
  minDays: 1,
  maxDays: 60,
  pickupAvailable: true,
  deliveryAvailable: true,
  insuranceType: "owner",
  cancellationPolicy: "moderate",
  rentalConditions: "Permis de plus de 2 ans. Carburant : rendre au même niveau.",
  ...over,
});

/** Crée un propriétaire et un véhicule publié avec tous les documents validés. */
export async function makePublishedVehicle(over: Record<string, unknown> = {}) {
  const { db } = await import("../../src/server/db");
  const vehicles = await import("../../src/server/services/vehicles");
  const documents = await import("../../src/server/services/documents");
  const admin = await import("../../src/server/services/admin");
  const ownerId = await makeUser({ owner: true });
  const [dakar] = await db()`select id from cx.cities where slug = 'dakar'`;
  const id = await vehicles.createVehicle(ownerId, vehicles.vehicleSchema.parse(baseVehicle(dakar.id, over)));
  for (let i = 0; i < 3; i++) await vehicles.addPhoto(ownerId, id, tinyJpeg());
  await documents.uploadDocument(ownerId, "id_card", tinyPdf());
  for (const t of ["vehicle_registration", "technical_inspection", "vehicle_insurance"] as const) await documents.uploadDocument(ownerId, t, tinyPdf(), id);
  await vehicles.submitForReview(ownerId, id);
  const adminId = await makeSuperAdmin();
  const docs = await db()`select id from cx.documents where user_id = ${ownerId}`;
  for (const d of docs) await admin.reviewDocument(adminId, d.id, { decision: "approved" });
  await admin.approveVehicle(adminId, id);
  return { ownerId, vehicleId: id, adminId, cityId: dakar.id as number };
}
