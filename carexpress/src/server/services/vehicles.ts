import { z } from "zod";
import { db } from "../db";
import { AppError, toAppError } from "../errors";
import { deleteObject, IMAGE_TYPES, MAX_IMAGE_BYTES, putObject, readUpload } from "../storage";

export const CATEGORIES = ["citadine", "berline", "suv", "4x4", "luxe", "minibus", "utilitaire"] as const;
export const FEATURES = [
  "air_conditioning", "bluetooth", "gps", "rear_camera", "parking_sensors", "child_seat", "usb", "cruise_control",
  "leather_seats", "sunroof", "four_wheel_drive", "apple_carplay", "android_auto", "roof_rack", "wifi",
] as const;
export const MAX_PHOTOS = 12;

const int = (min = 0) => z.coerce.number().int().min(min);
const optInt = (min = 0) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().int().min(min).nullable());
const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());

export const vehicleSchema = z
  .object({
    title: z.string().trim().min(4).max(90),
    make: z.string().trim().min(2).max(40),
    model: z.string().trim().min(1).max(40),
    year: z.coerce.number().int().min(1980).max(new Date().getFullYear() + 1),
    category: z.enum(CATEGORIES),
    transmission: z.enum(["manual", "automatic"]),
    fuel: z.enum(["petrol", "diesel", "hybrid", "electric"]),
    seats: z.coerce.number().int().min(1).max(60),
    doors: optInt(1),
    luggage: optInt(0),
    color: z.string().trim().max(30).optional().nullable(),
    plateNumber: z.string().trim().toUpperCase().min(4).max(20),
    mileageKm: optInt(0),
    dailyKmLimit: optInt(1),
    extraKmFee: int().default(0),
    description: z.string().trim().max(3000).default(""),
    features: z.array(z.enum(FEATURES)).max(FEATURES.length).default([]),
    cityId: z.coerce.number().int().positive(),
    zoneId: optInt(1),
    lat: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(12).max(17).nullable()),
    lng: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(-18).max(-11).nullable()),
    pickupAddress: z.string().trim().max(300).optional().nullable(),
    offersSelfDrive: bool,
    offersWithDriver: bool,
    priceSelfDrive: optInt(1000),
    priceWithDriver: optInt(1000),
    weeklyDiscountPct: int().max(50).default(0),
    monthlyDiscountPct: int().max(70).default(0),
    securityDeposit: int().default(0),
    minDays: int(1).default(1),
    maxDays: int(1).default(30),
    minDriverAge: int(18).max(80).default(21),
    minLicenseYears: int(0).max(40).default(2),
    pickupAvailable: bool,
    deliveryAvailable: bool,
    insuranceType: z.enum(["owner", "partner"]),
    insurancePartnerId: optInt(1),
    cancellationPolicy: z.enum(["flexible", "moderate", "strict"]),
    rentalConditions: z.string().trim().max(5000).default(""),
    fuelPolicy: z.enum(["same_level", "full_to_full", "included"]).default("same_level"),
  })
  .superRefine((v, ctx) => {
    if (!v.offersSelfDrive && !v.offersWithDriver) ctx.addIssue({ code: "custom", path: ["offersSelfDrive"], message: "MODE_REQUIRED" });
    if (v.offersSelfDrive && !v.priceSelfDrive) ctx.addIssue({ code: "custom", path: ["priceSelfDrive"], message: "PRICE_REQUIRED" });
    if (v.offersWithDriver && !v.priceWithDriver) ctx.addIssue({ code: "custom", path: ["priceWithDriver"], message: "PRICE_REQUIRED" });
    if (!v.pickupAvailable && !v.deliveryAvailable) ctx.addIssue({ code: "custom", path: ["pickupAvailable"], message: "HANDOVER_REQUIRED" });
    if (v.maxDays < v.minDays) ctx.addIssue({ code: "custom", path: ["maxDays"], message: "DAYS_RANGE" });
    if (v.insuranceType === "partner" && !v.insurancePartnerId) ctx.addIssue({ code: "custom", path: ["insurancePartnerId"], message: "PARTNER_REQUIRED" });
  });
export type VehicleInput = z.infer<typeof vehicleSchema>;

async function assertOwner(userId: string) {
  const [u] = await db()`select is_owner, status from cx.users where id = ${userId}`;
  if (!u || u.status !== "active") throw new AppError("FORBIDDEN", 403);
  if (!u.is_owner) throw new AppError("OWNER_REQUIRED", 403);
}

async function ownedVehicle(ownerId: string, vehicleId: string) {
  const [v] = await db()`select id, status, owner_id from cx.vehicles where id = ${vehicleId} and owner_id = ${ownerId}`;
  if (!v) throw new AppError("VEHICLE_NOT_FOUND", 404);
  return v as { id: string; status: string; owner_id: string };
}

const row = (v: VehicleInput) => ({
  title: v.title, make: v.make, model: v.model, year: v.year, category: v.category, transmission: v.transmission,
  fuel: v.fuel, seats: v.seats, doors: v.doors ?? null, luggage: v.luggage ?? null, color: v.color || null,
  plate_number: v.plateNumber, mileage_km: v.mileageKm ?? null, daily_km_limit: v.dailyKmLimit ?? null,
  extra_km_fee: v.extraKmFee, description: v.description, features: v.features, city_id: v.cityId,
  zone_id: v.zoneId ?? null, lat: v.lat ?? null, lng: v.lng ?? null, pickup_address: v.pickupAddress || null,
  offers_self_drive: v.offersSelfDrive, offers_with_driver: v.offersWithDriver,
  price_self_drive: v.offersSelfDrive ? v.priceSelfDrive : null, price_with_driver: v.offersWithDriver ? v.priceWithDriver : null,
  weekly_discount_pct: v.weeklyDiscountPct, monthly_discount_pct: v.monthlyDiscountPct, security_deposit: v.securityDeposit,
  min_days: v.minDays, max_days: v.maxDays, min_driver_age: v.minDriverAge, min_license_years: v.minLicenseYears,
  pickup_available: v.pickupAvailable, delivery_available: v.deliveryAvailable, insurance_type: v.insuranceType,
  insurance_partner_id: v.insuranceType === "partner" ? v.insurancePartnerId : null,
  rental_conditions: v.rentalConditions, fuel_policy: v.fuelPolicy,
});

export async function createVehicle(ownerId: string, input: VehicleInput) {
  await assertOwner(ownerId);
  const sql = db();
  const [policy] = await sql`select id from cx.cancellation_policies where slug = ${input.cancellationPolicy} and active`;
  if (!policy) throw new AppError("INVALID_DATA");
  try {
    const values = { ...row(input), owner_id: ownerId, status: "draft", cancellation_policy_id: policy.id };
    const [v] = await sql`insert into cx.vehicles ${sql(values as never)} returning id`;
    return v.id as string;
  } catch (e) {
    throw toAppError(e);
  }
}

export async function updateVehicle(ownerId: string, vehicleId: string, input: VehicleInput) {
  const v = await ownedVehicle(ownerId, vehicleId);
  if (v.status === "archived" || v.status === "suspended") throw new AppError("INVALID_STATUS");
  const sql = db();
  try {
    await sql`update cx.vehicles set ${sql(row(input) as never)},
      cancellation_policy_id = (select id from cx.cancellation_policies where slug = ${input.cancellationPolicy} and active),
      status = case when status = 'rejected' then 'draft'::cx.vehicle_status else status end
      where id = ${vehicleId} and owner_id = ${ownerId}`;
  } catch (e) {
    throw toAppError(e);
  }
}

export async function deleteVehicle(ownerId: string, vehicleId: string) {
  await ownedVehicle(ownerId, vehicleId);
  const sql = db();
  const [{ active }] = await sql`select count(*)::int as active from cx.bookings
    where vehicle_id = ${vehicleId} and status in ('pending_payment', 'confirmed', 'in_progress')`;
  if (active > 0) throw new AppError("VEHICLE_HAS_ACTIVE_BOOKINGS", 409);
  const [{ any }] = await sql`select count(*)::int as any from cx.bookings where vehicle_id = ${vehicleId}`;
  if (any > 0) {
    // Historique conservé (réservations, comptabilité) : la fiche est archivée.
    await sql`update cx.vehicles set status = 'archived', featured_until = null where id = ${vehicleId}`;
    await sql`delete from cx.vehicle_calendar where vehicle_id = ${vehicleId} and kind = 'block'`;
    return "archived" as const;
  }
  const photos = await sql`select storage_path from cx.vehicle_photos where vehicle_id = ${vehicleId}`;
  const docs = await sql`select storage_path from cx.documents where vehicle_id = ${vehicleId}`;
  await sql`delete from cx.vehicles where id = ${vehicleId}`;
  await Promise.all([...photos, ...docs].map((p) => deleteObject(p.storage_path)));
  return "deleted" as const;
}

// ── Photos ─────────────────────────────────────────────────────────────
export async function addPhoto(ownerId: string, vehicleId: string, file: File) {
  await ownedVehicle(ownerId, vehicleId);
  const sql = db();
  const [{ n }] = await sql`select count(*)::int as n from cx.vehicle_photos where vehicle_id = ${vehicleId}`;
  if (n >= MAX_PHOTOS) throw new AppError("PHOTO_LIMIT");
  const { buf, mime } = await readUpload(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
  const path = await putObject(`vehicles/${vehicleId}`, buf, mime);
  const [p] = await sql`insert into cx.vehicle_photos(vehicle_id, storage_path, sort)
    values (${vehicleId}, ${path}, ${n}) returning id`;
  return p.id as string;
}

export async function removePhoto(ownerId: string, vehicleId: string, photoId: string) {
  await ownedVehicle(ownerId, vehicleId);
  const [p] = await db()`delete from cx.vehicle_photos where id = ${photoId} and vehicle_id = ${vehicleId} returning storage_path`;
  if (p) await deleteObject(p.storage_path);
}

export async function reorderPhotos(ownerId: string, vehicleId: string, ids: string[]) {
  await ownedVehicle(ownerId, vehicleId);
  const sql = db();
  await sql.begin(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      await tx`update cx.vehicle_photos set sort = ${i} where id = ${ids[i]} and vehicle_id = ${vehicleId}`;
    }
  });
}

// ── Publication ────────────────────────────────────────────────────────
export async function publicationChecklist(vehicleId: string, strict = false): Promise<string[]> {
  const [r] = await db()`select cx.vehicle_publication_checklist(${vehicleId}, ${strict}) as missing`;
  return r.missing || [];
}

export async function submitForReview(ownerId: string, vehicleId: string) {
  const v = await ownedVehicle(ownerId, vehicleId);
  if (!["draft", "rejected"].includes(v.status)) throw new AppError("INVALID_STATUS");
  const missing = await publicationChecklist(vehicleId, false);
  if (missing.length) throw new AppError("PUBLICATION_REQUIREMENTS", 400, missing.join(","));
  await db()`update cx.vehicles set status = 'pending_review', rejection_reason = null where id = ${vehicleId}`;
}

export async function setPaused(ownerId: string, vehicleId: string, paused: boolean) {
  const v = await ownedVehicle(ownerId, vehicleId);
  // Mise en pause par le propriétaire = retour en brouillon (n'apparaît plus dans la recherche).
  if (paused && v.status === "published") await db()`update cx.vehicles set status = 'draft' where id = ${vehicleId}`;
  if (!paused && v.status === "draft") await submitForReview(ownerId, vehicleId);
}

// ── Calendrier ─────────────────────────────────────────────────────────
export async function addBlock(ownerId: string, vehicleId: string, start: Date, end: Date, note?: string) {
  await ownedVehicle(ownerId, vehicleId);
  if (!(end > start)) throw new AppError("INVALID_PERIOD");
  try {
    return await db().begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended('vehicle:' || ${vehicleId}::text, 0))`;
      const [b] = await tx`insert into cx.vehicle_calendar(vehicle_id, period, kind, note, created_by)
        values (${vehicleId}, tstzrange(${start}, ${end}, '[)'), 'block', ${note || null}, ${ownerId}) returning id`;
      return b.id as string;
    });
  } catch (e) {
    const err = toAppError(e);
    throw err.code === "VEHICLE_UNAVAILABLE" ? new AppError("VEHICLE_BLOCK_CONFLICT", 409) : err;
  }
}

export async function removeBlock(ownerId: string, vehicleId: string, blockId: string) {
  await ownedVehicle(ownerId, vehicleId);
  await db()`delete from cx.vehicle_calendar where id = ${blockId} and vehicle_id = ${vehicleId} and kind = 'block'`;
}

export async function calendar(vehicleId: string, from: Date, to: Date, withDetails = false) {
  const rows = await db()`
    select c.id, c.kind, lower(c.period) as start_at, upper(c.period) as end_at, c.note,
           b.reference, b.status as booking_status
    from cx.vehicle_calendar c left join cx.bookings b on b.id = c.booking_id
    where c.vehicle_id = ${vehicleId} and c.period && tstzrange(${from}, ${to}, '[)')
    order by lower(c.period)`;
  return rows.map((r) => ({
    id: r.id as string,
    kind: r.kind as "booking" | "block",
    start: (r.start_at as Date).toISOString(),
    end: (r.end_at as Date).toISOString(),
    ...(withDetails ? { note: r.note as string | null, reference: r.reference as string | null, bookingStatus: r.booking_status as string | null } : {}),
  }));
}

// ── Recherche publique ─────────────────────────────────────────────────
export const searchSchema = z.object({
  city: z.string().trim().max(40).optional(),
  zone: z.coerce.number().int().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().min(1).max(500).default(30),
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional(),
  category: z.enum(CATEGORIES).optional(),
  mode: z.enum(["self", "driver", "any"]).default("any"),
  maxPrice: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().int().positive().optional(),
  transmission: z.enum(["manual", "automatic"]).optional(),
  seats: z.coerce.number().int().min(1).max(60).optional(),
  delivery: z.preprocess((v) => v === "1" || v === "true" || v === true, z.boolean()).default(false),
  available: z.preprocess((v) => v === "1" || v === "true" || v === true, z.boolean()).default(false),
  q: z.string().trim().max(60).optional(),
  sort: z.enum(["recommended", "price_asc", "price_desc", "rating", "newest", "distance"]).default("recommended"),
  page: z.coerce.number().int().min(1).max(100).default(1),
  perPage: z.coerce.number().int().min(1).max(48).default(18),
});
export type SearchInput = z.infer<typeof searchSchema>;

export type VehicleCard = {
  id: string; title: string; make: string; model: string; year: number; category: string;
  transmission: string; fuel: string; seats: number; cityName: string; citySlug: string; zoneName: string | null;
  offersSelfDrive: boolean; offersWithDriver: boolean; priceSelfDrive: number | null; priceWithDriver: number | null;
  fromPrice: number; ratingAvg: number; ratingCount: number; photoId: string | null; featured: boolean;
  deliveryAvailable: boolean; distanceKm: number | null; ownerType: string; ownerName: string; insuranceType: string;
};

const cardFromRow = (r: Record<string, unknown>): VehicleCard => ({
  id: r.id as string, title: r.title as string, make: r.make as string, model: r.model as string, year: r.year as number,
  category: r.category as string, transmission: r.transmission as string, fuel: r.fuel as string, seats: r.seats as number,
  cityName: r.city_name as string, citySlug: r.city_slug as string, zoneName: (r.zone_name as string) || null,
  offersSelfDrive: r.offers_self_drive as boolean, offersWithDriver: r.offers_with_driver as boolean,
  priceSelfDrive: (r.price_self_drive as number) ?? null, priceWithDriver: (r.price_with_driver as number) ?? null,
  fromPrice: r.from_price as number, ratingAvg: Number(r.rating_avg), ratingCount: r.rating_count as number,
  photoId: (r.photo_id as string) || null, featured: !!r.featured, deliveryAvailable: r.delivery_available as boolean,
  distanceKm: r.distance_km == null ? null : Math.round(Number(r.distance_km) * 10) / 10,
  ownerType: r.owner_type as string, ownerName: (r.owner_name as string) || "", insuranceType: r.insurance_type as string,
});

export async function searchVehicles(f: SearchInput) {
  const sql = db();
  await sql`select cx.expire_holds()`;
  const start = f.start ? new Date(f.start) : null;
  const end = f.end ? new Date(f.end) : null;
  const hasPeriod = !!(start && end && end > start);
  const near = f.lat !== undefined && f.lng !== undefined;
  const priceExpr =
    f.mode === "self" ? sql`v.price_self_drive` : f.mode === "driver" ? sql`v.price_with_driver` : sql`least(coalesce(v.price_self_drive, 2147483647), coalesce(v.price_with_driver, 2147483647))`;
  const distanceExpr = near ? sql`cx.distance_km(${f.lat!}, ${f.lng!}, coalesce(v.lat, z.lat, c.lat), coalesce(v.lng, z.lng, c.lng))` : sql`null::float8`;

  const where = sql`
    v.status = 'published' and o.status = 'active'
    ${f.city ? sql`and c.slug = ${f.city}` : sql``}
    ${f.zone ? sql`and v.zone_id = ${f.zone}` : sql``}
    ${f.category ? sql`and v.category = ${f.category}` : sql``}
    ${f.mode === "self" ? sql`and v.offers_self_drive` : f.mode === "driver" ? sql`and v.offers_with_driver` : sql``}
    ${f.maxPrice ? sql`and ${priceExpr} <= ${f.maxPrice}` : sql``}
    ${f.minPrice ? sql`and ${priceExpr} >= ${f.minPrice}` : sql``}
    ${f.transmission ? sql`and v.transmission = ${f.transmission}` : sql``}
    ${f.seats ? sql`and v.seats >= ${f.seats}` : sql``}
    ${f.delivery ? sql`and v.delivery_available` : sql``}
    ${f.q ? sql`and (v.make || ' ' || v.model || ' ' || v.title) ilike ${"%" + f.q.replace(/[%_]/g, "") + "%"}` : sql``}
    ${near && !f.city ? sql`and ${distanceExpr} <= ${f.radius}` : sql``}
    ${hasPeriod ? sql`and not exists (select 1 from cx.vehicle_calendar k where k.vehicle_id = v.id and k.period && tstzrange(${start}, ${end}, '[)'))` : sql``}
    ${hasPeriod ? sql`and ceil(extract(epoch from (${end}::timestamptz - ${start}::timestamptz)) / 86400.0) between v.min_days and v.max_days` : sql``}
    ${!hasPeriod && f.available ? sql`and not exists (select 1 from cx.vehicle_calendar k where k.vehicle_id = v.id and k.period @> now())` : sql``}
  `;
  const order =
    f.sort === "price_asc" ? sql`from_price asc, v.created_at desc`
    : f.sort === "price_desc" ? sql`from_price desc, v.created_at desc`
    : f.sort === "rating" ? sql`v.rating_avg desc, v.rating_count desc`
    : f.sort === "newest" ? sql`v.published_at desc nulls last`
    : f.sort === "distance" && near ? sql`distance_km asc nulls last`
    : sql`(v.featured_until > now()) desc nulls last, v.rating_avg * least(v.rating_count, 10) desc, v.published_at desc nulls last`;

  const offset = (f.page - 1) * f.perPage;
  const rows = await sql`
    select v.id, v.title, v.make, v.model, v.year, v.category, v.transmission, v.fuel, v.seats,
      c.name as city_name, c.slug as city_slug, z.name as zone_name, v.offers_self_drive, v.offers_with_driver,
      v.price_self_drive, v.price_with_driver, ${priceExpr} as from_price, v.rating_avg, v.rating_count,
      v.delivery_available, v.insurance_type, (v.featured_until > now()) as featured, ${distanceExpr} as distance_km,
      o.owner_type, coalesce(o.company_name, split_part(o.full_name, ' ', 1)) as owner_name,
      (select p.id from cx.vehicle_photos p where p.vehicle_id = v.id order by p.sort limit 1) as photo_id,
      count(*) over() as total
    from cx.vehicles v
    join cx.users o on o.id = v.owner_id
    join cx.cities c on c.id = v.city_id
    left join cx.zones z on z.id = v.zone_id
    where ${where}
    order by ${order}
    limit ${f.perPage} offset ${offset}`;
  const total = rows.length ? Number(rows[0].total) : 0;
  return { items: rows.map(cardFromRow), total, page: f.page, pages: Math.max(1, Math.ceil(total / f.perPage)) };
}

export async function featuredVehicles(limit = 8) {
  return (await searchVehicles(searchSchema.parse({ perPage: limit }))).items.filter((v) => v.featured);
}

export async function popularVehicles(limit = 8) {
  const sql = db();
  const rows = await sql`
    select v.id from cx.vehicles v join cx.users o on o.id = v.owner_id
    where v.status = 'published' and o.status = 'active'
    order by (select count(*) from cx.bookings b where b.vehicle_id = v.id and b.status in ('confirmed', 'in_progress', 'completed')
              and b.created_at > now() - interval '90 days') desc, v.rating_count desc, v.views desc
    limit ${limit}`;
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id as string);
  const cards = await cardsByIds(ids);
  return ids.map((id) => cards.find((c) => c.id === id)!).filter(Boolean);
}

export async function cardsByIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db()`
    select v.id, v.title, v.make, v.model, v.year, v.category, v.transmission, v.fuel, v.seats,
      c.name as city_name, c.slug as city_slug, z.name as zone_name, v.offers_self_drive, v.offers_with_driver,
      v.price_self_drive, v.price_with_driver,
      least(coalesce(v.price_self_drive, 2147483647), coalesce(v.price_with_driver, 2147483647)) as from_price,
      v.rating_avg, v.rating_count, v.delivery_available, v.insurance_type, (v.featured_until > now()) as featured,
      null::float8 as distance_km, o.owner_type, coalesce(o.company_name, split_part(o.full_name, ' ', 1)) as owner_name,
      (select p.id from cx.vehicle_photos p where p.vehicle_id = v.id order by p.sort limit 1) as photo_id
    from cx.vehicles v join cx.users o on o.id = v.owner_id join cx.cities c on c.id = v.city_id
    left join cx.zones z on z.id = v.zone_id
    where v.id = any(${ids}::uuid[]) and v.status = 'published' and o.status = 'active'`;
  return rows.map(cardFromRow);
}

export async function categoryCounts() {
  const rows = await db()`select v.category, count(*)::int as n from cx.vehicles v join cx.users o on o.id = v.owner_id
    where v.status = 'published' and o.status = 'active' group by v.category`;
  return Object.fromEntries(rows.map((r) => [r.category, r.n])) as Record<string, number>;
}

export async function cityCounts() {
  return db()`select c.id, c.slug, c.name, c.region, c.is_popular, c.lat, c.lng,
      (select count(*)::int from cx.vehicles v join cx.users o on o.id = v.owner_id
        where v.city_id = c.id and v.status = 'published' and o.status = 'active') as vehicles
    from cx.cities c order by c.sort`;
}

export async function listCities() {
  const cities = await db()`select id, slug, name, region, lat, lng, is_popular from cx.cities order by sort`;
  const zones = await db()`select id, city_id, slug, name from cx.zones order by name`;
  return cities.map((c) => ({
    id: c.id as number, slug: c.slug as string, name: c.name as string, region: c.region as string,
    lat: c.lat as number, lng: c.lng as number, isPopular: c.is_popular as boolean,
    zones: zones.filter((z) => z.city_id === c.id).map((z) => ({ id: z.id as number, slug: z.slug as string, name: z.name as string })),
  }));
}

// ── Fiche publique ─────────────────────────────────────────────────────
export async function getPublicVehicle(id: string, viewerId?: string | null) {
  const sql = db();
  const [v] = await sql`
    select v.*, c.name as city_name, c.slug as city_slug, z.name as zone_name,
      o.full_name as owner_full_name, o.company_name as owner_company, o.owner_type, o.created_at as owner_since, o.status as owner_status,
      p.slug as policy_slug, p.rules as policy_rules,
      ip.name as partner_name, ip.daily_premium as partner_premium, ip.coverage_summary as partner_coverage,
      (ip.active and ip.contract_confirmed) as partner_active
    from cx.vehicles v join cx.users o on o.id = v.owner_id join cx.cities c on c.id = v.city_id
    left join cx.zones z on z.id = v.zone_id join cx.cancellation_policies p on p.id = v.cancellation_policy_id
    left join cx.insurance_partners ip on ip.id = v.insurance_partner_id
    where v.id = ${id}`;
  if (!v) return null;
  const isOwner = viewerId && viewerId === v.owner_id;
  if ((v.status !== "published" || v.owner_status !== "active") && !isOwner) return null;
  const photos = await sql`select id from cx.vehicle_photos where vehicle_id = ${id} order by sort`;
  const reviews = await sql`select r.id, r.rating, r.comment, r.owner_reply, r.created_at, split_part(u.full_name, ' ', 1) as author
    from cx.reviews r join cx.users u on u.id = r.client_id where r.vehicle_id = ${id} and r.status = 'published'
    order by r.created_at desc limit 20`;
  const zones = await sql`select d.id, d.fee, c.name as city_name, z.name as zone_name
    from cx.owner_delivery_zones d join cx.cities c on c.id = d.city_id left join cx.zones z on z.id = d.zone_id
    where d.owner_id = ${v.owner_id} and d.active order by c.sort, z.name nulls first`;
  const [ownerStats] = await sql`select count(*)::int as vehicles from cx.vehicles where owner_id = ${v.owner_id} and status = 'published'`;
  if (!isOwner) await sql`update cx.vehicles set views = views + 1 where id = ${id}`;
  return {
    id: v.id as string, title: v.title, make: v.make, model: v.model, year: v.year, category: v.category,
    transmission: v.transmission, fuel: v.fuel, seats: v.seats, doors: v.doors, luggage: v.luggage, color: v.color,
    mileageKm: v.mileage_km, dailyKmLimit: v.daily_km_limit, extraKmFee: v.extra_km_fee, description: v.description,
    features: v.features as string[], cityName: v.city_name, citySlug: v.city_slug, zoneName: v.zone_name,
    lat: v.lat ?? null, lng: v.lng ?? null,
    offersSelfDrive: v.offers_self_drive, offersWithDriver: v.offers_with_driver,
    priceSelfDrive: v.price_self_drive, priceWithDriver: v.price_with_driver,
    weeklyDiscountPct: v.weekly_discount_pct, monthlyDiscountPct: v.monthly_discount_pct,
    securityDeposit: v.security_deposit, minDays: v.min_days, maxDays: v.max_days, minDriverAge: v.min_driver_age,
    minLicenseYears: v.min_license_years, pickupAvailable: v.pickup_available, deliveryAvailable: v.delivery_available,
    insuranceType: v.insurance_type, partner: v.insurance_type === "partner" ? { name: v.partner_name, premium: v.partner_premium, coverage: v.partner_coverage, active: !!v.partner_active } : null,
    policy: { slug: v.policy_slug as string, rules: v.policy_rules as { min_hours: number; refund_pct: number }[] },
    rentalConditions: v.rental_conditions, fuelPolicy: v.fuel_policy, status: v.status,
    ratingAvg: Number(v.rating_avg), ratingCount: v.rating_count, featured: v.featured_until && new Date(v.featured_until) > new Date(),
    owner: {
      id: v.owner_id as string, name: (v.owner_company as string) || (v.owner_full_name as string).split(" ")[0],
      type: v.owner_type as string, since: (v.owner_since as Date).toISOString(), vehicles: ownerStats.vehicles as number,
    },
    photos: photos.map((p) => p.id as string),
    reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, ownerReply: r.owner_reply, createdAt: (r.created_at as Date).toISOString(), author: r.author })),
    deliveryZones: zones.map((z) => ({ id: z.id as number, fee: z.fee as number, label: z.zone_name ? `${z.city_name} – ${z.zone_name}` : (z.city_name as string) })),
  };
}
export type PublicVehicle = NonNullable<Awaited<ReturnType<typeof getPublicVehicle>>>;

// ── Espace propriétaire ────────────────────────────────────────────────
export async function ownerVehicles(ownerId: string) {
  return db()`
    select v.id, v.title, v.make, v.model, v.year, v.status, v.category, v.price_self_drive, v.price_with_driver,
      v.rating_avg, v.rating_count, v.views, v.featured_until, v.rejection_reason, c.name as city_name,
      (select p.id from cx.vehicle_photos p where p.vehicle_id = v.id order by p.sort limit 1) as photo_id,
      (select count(*)::int from cx.bookings b where b.vehicle_id = v.id and b.status in ('confirmed', 'in_progress')) as active_bookings,
      (select count(*)::int from cx.bookings b where b.vehicle_id = v.id and b.status = 'completed') as completed_bookings
    from cx.vehicles v join cx.cities c on c.id = v.city_id
    where v.owner_id = ${ownerId} and v.status <> 'archived' order by v.created_at desc`;
}

export async function ownerVehicle(ownerId: string, vehicleId: string) {
  const sql = db();
  const [v] = await sql`select v.*, p.slug as policy_slug from cx.vehicles v join cx.cancellation_policies p on p.id = v.cancellation_policy_id
    where v.id = ${vehicleId} and v.owner_id = ${ownerId}`;
  if (!v) return null;
  const photos = await sql`select id, sort from cx.vehicle_photos where vehicle_id = ${vehicleId} order by sort`;
  const docs = await sql`select id, type, status, rejection_reason, expires_on, created_at from cx.documents
    where vehicle_id = ${vehicleId} order by created_at desc`;
  return { v, photos, docs };
}

export function toVehicleInput(v: Record<string, unknown>): Partial<VehicleInput> {
  return {
    title: v.title as string, make: v.make as string, model: v.model as string, year: v.year as number,
    category: v.category as VehicleInput["category"], transmission: v.transmission as VehicleInput["transmission"],
    fuel: v.fuel as VehicleInput["fuel"], seats: v.seats as number, doors: v.doors as number, luggage: v.luggage as number,
    color: v.color as string, plateNumber: v.plate_number as string, mileageKm: v.mileage_km as number,
    dailyKmLimit: v.daily_km_limit as number, extraKmFee: v.extra_km_fee as number, description: v.description as string,
    features: v.features as VehicleInput["features"], cityId: v.city_id as number, zoneId: v.zone_id as number,
    lat: v.lat as number, lng: v.lng as number, pickupAddress: v.pickup_address as string,
    offersSelfDrive: v.offers_self_drive as boolean, offersWithDriver: v.offers_with_driver as boolean,
    priceSelfDrive: v.price_self_drive as number, priceWithDriver: v.price_with_driver as number,
    weeklyDiscountPct: v.weekly_discount_pct as number, monthlyDiscountPct: v.monthly_discount_pct as number,
    securityDeposit: v.security_deposit as number, minDays: v.min_days as number, maxDays: v.max_days as number,
    minDriverAge: v.min_driver_age as number, minLicenseYears: v.min_license_years as number,
    pickupAvailable: v.pickup_available as boolean, deliveryAvailable: v.delivery_available as boolean,
    insuranceType: v.insurance_type as VehicleInput["insuranceType"], insurancePartnerId: v.insurance_partner_id as number,
    cancellationPolicy: v.policy_slug as VehicleInput["cancellationPolicy"], rentalConditions: v.rental_conditions as string,
    fuelPolicy: v.fuel_policy as VehicleInput["fuelPolicy"],
  };
}

export async function requestFeatured(ownerId: string, vehicleId: string, days: number, message?: string) {
  const v = await ownedVehicle(ownerId, vehicleId);
  if (v.status !== "published") throw new AppError("INVALID_STATUS");
  const [pending] = await db()`select id from cx.featured_requests where vehicle_id = ${vehicleId} and status = 'pending'`;
  if (pending) throw new AppError("ALREADY_EXISTS", 409);
  await db()`insert into cx.featured_requests(vehicle_id, owner_id, days, message) values (${vehicleId}, ${ownerId}, ${days}, ${message || null})`;
}
