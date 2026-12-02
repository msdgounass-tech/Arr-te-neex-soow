import { db } from "../db";
import { AppError } from "../errors";
import { deleteObject, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, putObject, readUpload } from "../storage";

export const PERSONAL_DOCS = ["id_card", "passport", "driver_license", "business_registration", "proof_of_address"] as const;
export const VEHICLE_DOCS = ["vehicle_registration", "vehicle_insurance", "technical_inspection"] as const;
export type DocType = (typeof PERSONAL_DOCS)[number] | (typeof VEHICLE_DOCS)[number];

export async function uploadDocument(userId: string, type: DocType, file: File, vehicleId?: string | null, expiresOn?: string | null) {
  const isVehicleDoc = (VEHICLE_DOCS as readonly string[]).includes(type);
  if (!isVehicleDoc && !(PERSONAL_DOCS as readonly string[]).includes(type)) throw new AppError("INVALID_DATA");
  if (isVehicleDoc) {
    if (!vehicleId) throw new AppError("INVALID_DATA");
    const [v] = await db()`select id from cx.vehicles where id = ${vehicleId} and owner_id = ${userId}`;
    if (!v) throw new AppError("VEHICLE_NOT_FOUND", 404);
  }
  const { buf, mime, size } = await readUpload(file, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES);
  const path = await putObject(`documents/${userId}`, buf, mime);
  const exp = expiresOn && /^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ? expiresOn : null;
  const [d] = await db()`insert into cx.documents(user_id, vehicle_id, type, storage_path, mime_type, size_bytes, expires_on)
    values (${userId}, ${isVehicleDoc ? vehicleId! : null}, ${type}, ${path}, ${mime}, ${size}, ${exp}) returning id`;
  return d.id as string;
}

export async function deleteDocument(userId: string, documentId: string) {
  const [d] = await db()`delete from cx.documents where id = ${documentId} and user_id = ${userId} and status in ('pending', 'rejected')
    returning storage_path`;
  if (!d) throw new AppError("INVALID_STATUS");
  await deleteObject(d.storage_path);
}

export async function userDocuments(userId: string) {
  return db()`select d.id, d.type, d.status, d.rejection_reason, d.expires_on, d.created_at, d.vehicle_id, v.title as vehicle_title
    from cx.documents d left join cx.vehicles v on v.id = d.vehicle_id where d.user_id = ${userId} order by d.created_at desc`;
}

export async function documentQueue(status = "pending") {
  return db()`select d.id, d.type, d.status, d.created_at, d.expires_on, d.mime_type, d.vehicle_id, v.title as vehicle_title,
      u.id as user_id, u.full_name, u.email::text as email, u.phone, u.is_owner, u.owner_type
    from cx.documents d join cx.users u on u.id = d.user_id left join cx.vehicles v on v.id = d.vehicle_id
    where d.status = ${status} order by d.created_at asc limit 200`;
}

/** Statut de vérification d'un client pour la location sans chauffeur. */
export async function verificationStatus(userId: string) {
  const sql = db();
  const docs = await sql`select type, status, expires_on from cx.documents where user_id = ${userId}`;
  const state = (types: string[]) => {
    const list = docs.filter((d) => types.includes(d.type));
    const today = new Date().toISOString().slice(0, 10);
    if (list.some((d) => d.status === "approved" && (!d.expires_on || String(d.expires_on) >= today))) return "approved";
    if (list.some((d) => d.status === "pending")) return "pending";
    if (list.some((d) => d.status === "rejected")) return "rejected";
    if (list.some((d) => d.status === "expired")) return "expired";
    return "missing";
  };
  return {
    identity: state(["id_card", "passport"]),
    license: state(["driver_license"]),
    business: state(["business_registration"]),
  };
}
