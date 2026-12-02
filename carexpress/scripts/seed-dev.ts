/**
 * Données de démonstration pour le DÉVELOPPEMENT uniquement (refuse de tourner en production).
 * Crée un super-admin, deux propriétaires, un client et quelques annonces publiées via les
 * mêmes services que l'application (documents déposés puis validés par l'admin).
 * Les photos sont des visuels générés marqués « démo » : à remplacer par de vraies photos.
 * Usage : npm run db:seed   (mot de passe de tous les comptes : CX_SEED_PASSWORD ou "Demo12345!")
 */
import { db } from "../src/server/db";
import { register, registerSchema } from "../src/server/services/auth";
import * as vehicles from "../src/server/services/vehicles";
import * as documents from "../src/server/services/documents";
import * as admin from "../src/server/services/admin";
import { saveDeliveryZone } from "../src/server/services/social";

if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
  console.error("seed-dev refuse de s'exécuter en production.");
  process.exit(1);
}
const PASSWORD = process.env.CX_SEED_PASSWORD || "Demo12345!";

function pdf() {
  return new File([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "doc.pdf", { type: "application/pdf" });
}

let _browser: import("playwright").Browser | null = null;
async function browser() {
  if (!_browser) _browser = await (await import("playwright")).chromium.launch();
  return _browser;
}

async function renderPhoto(color: string, bg: string, label: string): Promise<File> {
  const page = await (await browser()).newPage({ viewport: { width: 1200, height: 800 } });
  await page.setContent(`<html><body style="margin:0;width:1200px;height:800px;background:radial-gradient(circle at 30% 20%, #fff 0%, ${bg} 70%);display:grid;place-items:center;font-family:sans-serif">
    <svg viewBox="0 0 640 240" width="980">
      <ellipse cx="332" cy="214" rx="290" ry="14" fill="#000" opacity="0.15"/>
      <path d="M48 172 L40 146 Q38 128 58 122 L176 108 Q214 70 262 62 L392 60 Q430 62 470 100 L560 112 Q600 118 604 146 L606 168 Q606 174 600 174 L540 174 A54 54 0 0 0 432 174 L232 174 A54 54 0 0 0 124 174 L56 174 Q48 174 48 172 Z" fill="${color}"/>
      <path d="M200 110 Q228 82 264 76 L318 74 L318 110 Z" fill="#dfe3ea"/><path d="M332 74 L390 74 Q418 76 448 106 L332 110 Z" fill="#dfe3ea"/>
      <path d="M66 140 L596 134" stroke="#FF5A1F" stroke-width="5" stroke-linecap="round"/>
      <circle cx="178" cy="176" r="44" fill="#1d1d21"/><circle cx="178" cy="176" r="27" fill="#d9dade"/>
      <circle cx="486" cy="176" r="44" fill="#1d1d21"/><circle cx="486" cy="176" r="27" fill="#d9dade"/>
    </svg>
    <div style="position:absolute;left:40px;bottom:32px;font-size:22px;font-weight:700;color:#0c0c0e;opacity:.55">${label} · photo de démonstration</div>
  </body></html>`);
  const buf = await page.screenshot({ type: "jpeg", quality: 82 });
  await page.close();
  return new File([new Uint8Array(buf)], "photo.jpg", { type: "image/jpeg" });
}

async function user(email: string, fullName: string, phone: string, owner?: { type: "individual" | "agency" | "company"; company?: string }) {
  const sql = db();
  const [ex] = await sql`select id from cx.users where email = ${email}`;
  if (ex) return ex.id as string;
  const id = await register(registerSchema.parse({ fullName, email, phone, password: PASSWORD, asOwner: !!owner, ownerType: owner?.type, companyName: owner?.company }));
  await sql`update cx.users set email_verified_at = now(), phone_verified_at = now(), birth_date = '1990-05-12' where id = ${id}`;
  return id;
}

const CARS = [
  { title: "Toyota Corolla 2022 automatique", make: "Toyota", model: "Corolla", year: 2022, category: "berline", seats: 5, self: 35000, driver: 50000, color: "#e8e8ea", bg: "#ffe5d6" },
  { title: "Hyundai Tucson 2023", make: "Hyundai", model: "Tucson", year: 2023, category: "suv", seats: 5, self: 55000, driver: 70000, color: "#1f2a44", bg: "#e9eef7" },
  { title: "Toyota Land Cruiser Prado", make: "Toyota", model: "Land Cruiser Prado", year: 2021, category: "4x4", seats: 7, self: 90000, driver: 110000, color: "#0c0c0e", bg: "#efe6dc" },
  { title: "Kia Picanto citadine", make: "Kia", model: "Picanto", year: 2022, category: "citadine", seats: 4, self: 20000, driver: 32000, color: "#ff5a1f", bg: "#fff4ee" },
  { title: "Mercedes Classe E 2022", make: "Mercedes-Benz", model: "Classe E", year: 2022, category: "luxe", seats: 5, self: null, driver: 150000, color: "#2b2b30", bg: "#e7e7ea" },
  { title: "Toyota Hiace 15 places", make: "Toyota", model: "Hiace", year: 2020, category: "minibus", seats: 15, self: null, driver: 85000, color: "#f4f4f6", bg: "#e3ecf3" },
];

async function main() {
  const sql = db();
  const adminId = await user("admin@carexpress.test", "Admin CarExpress", "770000001");
  await sql`insert into cx.admin_members(user_id, is_super) values (${adminId}, true) on conflict do nothing`;
  const agency = await user("agence@carexpress.test", "Moussa Diop", "770000002", { type: "agency", company: "Teranga Auto Location" });
  const indiv = await user("proprio@carexpress.test", "Awa Ndiaye", "770000003", { type: "individual" });
  await user("client@carexpress.test", "Fatou Sow", "770000004");

  const [{ n }] = await sql`select count(*)::int as n from cx.vehicles where status = 'published'`;
  if (n > 0) { console.log("Annonces déjà présentes, rien à ajouter."); await sql.end(); return; }

  const [dakar] = await sql`select id from cx.cities where slug = 'dakar'`;
  const [thies] = await sql`select id from cx.cities where slug = 'thies'`;
  const zones = await sql`select id, name from cx.zones where city_id = ${dakar.id} order by name`;
  for (const [i, z] of zones.slice(0, 4).entries()) await saveDeliveryZone(agency, { cityId: dakar.id, zoneId: z.id, fee: 3000 + i * 1000 });
  await saveDeliveryZone(agency, { cityId: dakar.id, zoneId: null, fee: 7000 });

  for (const owner of [agency, indiv]) {
    await documents.uploadDocument(owner, "id_card", pdf());
  }
  await documents.uploadDocument(agency, "business_registration", pdf());
  for (const [i, c] of CARS.entries()) {
    const owner = i % 3 === 2 ? indiv : agency;
    const id = await vehicles.createVehicle(owner, vehicles.vehicleSchema.parse({
      title: c.title, make: c.make, model: c.model, year: c.year, category: c.category,
      transmission: "automatic", fuel: c.category === "minibus" || c.category === "4x4" ? "diesel" : "petrol",
      seats: c.seats, doors: c.seats > 7 ? 4 : 5, luggage: 3, plateNumber: `DK-${1000 + i}-AA`,
      description: `${c.make} ${c.model} entretenue régulièrement, climatisation, idéale pour vos déplacements au Sénégal.`,
      features: ["air_conditioning", "bluetooth", "usb", ...(c.category === "luxe" ? ["leather_seats", "gps"] : [])],
      cityId: i === 4 ? thies.id : dakar.id, zoneId: i === 4 ? null : zones[i % zones.length]?.id ?? null,
      pickupAddress: "Adresse communiquée après confirmation",
      offersSelfDrive: c.self != null, offersWithDriver: true, priceSelfDrive: c.self, priceWithDriver: c.driver,
      weeklyDiscountPct: 10, monthlyDiscountPct: 20, securityDeposit: c.self ? 150000 : 0,
      minDays: 1, maxDays: 60, pickupAvailable: true, deliveryAvailable: owner === agency,
      insuranceType: "owner", cancellationPolicy: (["flexible", "moderate", "strict"] as const)[i % 3],
      rentalConditions: "Permis de plus de 2 ans pour la location sans chauffeur. Sortie du territoire interdite sans accord écrit.",
      fuelPolicy: "same_level", dailyKmLimit: 250, extraKmFee: 150, minDriverAge: 23, minLicenseYears: 2,
    }));
    for (const bg of [c.bg, "#f2f2f4", "#e6e9ef"]) await vehicles.addPhoto(owner, id, await renderPhoto(c.color, bg, `${c.make} ${c.model}`));
    for (const t of ["vehicle_registration", "technical_inspection", "vehicle_insurance"] as const) await documents.uploadDocument(owner, t, pdf(), id);
    await vehicles.submitForReview(owner, id);
    const docs = await sql`select id from cx.documents where status = 'pending'`;
    for (const d of docs) await admin.reviewDocument(adminId, d.id, { decision: "approved" });
    await admin.approveVehicle(adminId, id);
    console.log(`✓ ${c.title}`);
  }
  console.log(`\nComptes (mot de passe « ${PASSWORD} ») : admin@, agence@, proprio@, client@carexpress.test`);
  await _browser?.close();
  await sql.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
