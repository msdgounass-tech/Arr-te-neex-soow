"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, rateLimit } from "@/server/http";
import { requireUser } from "@/server/session";
import { AppError } from "@/server/errors";
import * as vehicles from "@/server/services/vehicles";
import * as social from "@/server/services/social";
import { declareCash, markPickedUp, markReturned } from "@/server/services/bookings";
import { uploadDocument, VEHICLE_DOCS, type DocType } from "@/server/services/documents";
import { fromLocalInput } from "@/lib/format";

const uuid = z.string().uuid();

async function requireOwner() {
  const u = await requireUser();
  if (!u.isOwner) throw new AppError("OWNER_REQUIRED", 403);
  return u;
}

export async function becomeOwnerAction(input: { ownerType: string; companyName?: string }) {
  return runAction(async () => {
    const u = await requireUser();
    const type = z.enum(["individual", "agency", "company"]).parse(input.ownerType);
    await social.becomeOwner(u.id, type, input.companyName?.slice(0, 120) || null);
    revalidatePath("/", "layout");
    return true;
  });
}

// ── Véhicules ──────────────────────────────────────────────────────────
export async function saveVehicleAction(vehicleId: string | null, input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireOwner();
    await rateLimit(`vehicle-save:${u.id}`, 120, 3600);
    const data = vehicles.vehicleSchema.parse(input);
    if (vehicleId) {
      await vehicles.updateVehicle(u.id, uuid.parse(vehicleId), data);
      revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
      return vehicleId;
    }
    const id = await vehicles.createVehicle(u.id, data);
    revalidatePath("/proprietaire/vehicules");
    return id as string;
  });
}

export async function deleteVehicleAction(vehicleId: string) {
  const r = await runAction(async () => {
    const u = await requireOwner();
    return vehicles.deleteVehicle(u.id, uuid.parse(vehicleId));
  });
  if (r.ok) {
    revalidatePath("/proprietaire/vehicules");
    redirect(`/proprietaire/vehicules?${r.data === "archived" ? "archive" : "supprime"}=1`);
  }
  return r;
}

export async function addPhotosAction(vehicleId: string, form: FormData) {
  return runAction(async () => {
    const u = await requireOwner();
    await rateLimit(`photo:${u.id}`, 120, 3600);
    const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw new AppError("FILE_REQUIRED");
    for (const f of files.slice(0, vehicles.MAX_PHOTOS)) await vehicles.addPhoto(u.id, uuid.parse(vehicleId), f);
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return files.length;
  });
}

export async function removePhotoAction(vehicleId: string, photoId: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.removePhoto(u.id, uuid.parse(vehicleId), uuid.parse(photoId));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function reorderPhotosAction(vehicleId: string, ids: string[]) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.reorderPhotos(u.id, uuid.parse(vehicleId), z.array(uuid).max(vehicles.MAX_PHOTOS).parse(ids));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function uploadVehicleDocAction(vehicleId: string, form: FormData) {
  return runAction(async () => {
    const u = await requireOwner();
    await rateLimit(`doc:${u.id}`, 30, 3600);
    const type = String(form.get("type"));
    if (!(VEHICLE_DOCS as readonly string[]).includes(type)) throw new AppError("INVALID_DATA");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("FILE_REQUIRED");
    const id = uuid.parse(vehicleId);
    const { db } = await import("@/server/db");
    const [v] = await db()`select id from cx.vehicles where id = ${id} and owner_id = ${u.id}`;
    if (!v) throw new AppError("VEHICLE_NOT_FOUND", 404);
    const expires = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().parse(String(form.get("expiresOn") || "") || null);
    await uploadDocument(u.id, type as DocType, file, id, expires);
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function submitVehicleAction(vehicleId: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.submitForReview(u.id, uuid.parse(vehicleId));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function pauseVehicleAction(vehicleId: string, paused: boolean) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.setPaused(u.id, uuid.parse(vehicleId), paused);
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function addBlockAction(vehicleId: string, input: { start: string; end: string; note?: string }) {
  return runAction(async () => {
    const u = await requireOwner();
    const s = fromLocalInput(input.start), e = fromLocalInput(input.end);
    if (!s || !e) throw new AppError("INVALID_PERIOD");
    await vehicles.addBlock(u.id, uuid.parse(vehicleId), new Date(s), new Date(e), input.note?.slice(0, 200));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function removeBlockAction(vehicleId: string, blockId: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.removeBlock(u.id, uuid.parse(vehicleId), uuid.parse(blockId));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

export async function featuredAction(vehicleId: string, days: number, message: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await vehicles.requestFeatured(u.id, uuid.parse(vehicleId), z.coerce.number().int().min(1).max(90).parse(days), message.slice(0, 500));
    revalidatePath(`/proprietaire/vehicules/${vehicleId}`);
    return true;
  });
}

// ── Réservations ───────────────────────────────────────────────────────
export async function declareCashAction(bookingId: string, amount: number) {
  return runAction(async () => {
    const u = await requireOwner();
    await declareCash(uuid.parse(bookingId), u.id, z.coerce.number().int().positive().parse(amount));
    revalidatePath(`/proprietaire/reservations/${bookingId}`);
    return true;
  });
}

export async function pickedUpAction(bookingId: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await markPickedUp(uuid.parse(bookingId), u.id);
    revalidatePath(`/proprietaire/reservations/${bookingId}`);
    return true;
  });
}

export async function returnedAction(bookingId: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await markReturned(uuid.parse(bookingId), u.id);
    revalidatePath(`/proprietaire/reservations/${bookingId}`);
    return true;
  });
}

// ── Avis, livraison ────────────────────────────────────────────────────
export async function replyReviewAction(reviewId: string, reply: string) {
  return runAction(async () => {
    const u = await requireOwner();
    await social.replyToReview(u.id, uuid.parse(reviewId), z.string().trim().min(2).max(1000).parse(reply));
    revalidatePath("/proprietaire/avis");
    return true;
  });
}

export async function saveZoneAction(input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireOwner();
    await social.saveDeliveryZone(u.id, social.deliveryZoneSchema.parse(input));
    revalidatePath("/proprietaire/livraison");
    return true;
  });
}

export async function removeZoneAction(id: number) {
  return runAction(async () => {
    const u = await requireOwner();
    await social.removeDeliveryZone(u.id, z.coerce.number().int().positive().parse(id));
    revalidatePath("/proprietaire/livraison");
    return true;
  });
}
