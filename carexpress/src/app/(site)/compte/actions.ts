"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, rateLimit } from "@/server/http";
import { requireUser, sessionToken } from "@/server/session";
import { cancelBooking } from "@/server/services/bookings";
import * as social from "@/server/services/social";
import { uploadDocument, deleteDocument, PERSONAL_DOCS, type DocType } from "@/server/services/documents";
import { changePassword, revokeAllSessions } from "@/server/services/auth";
import { passwordSchema } from "@/server/validation";
import { AppError } from "@/server/errors";

const uuid = z.string().uuid();

export async function cancelBookingAction(bookingId: string, reason: string, role: "client" | "owner") {
  return runAction(async () => {
    const u = await requireUser();
    if (role === "owner" && !u.isOwner) throw new AppError("FORBIDDEN", 403);
    const r = await cancelBooking(uuid.parse(bookingId), u.id, role, z.string().trim().min(3).max(500).parse(reason));
    revalidatePath(role === "owner" ? "/proprietaire/reservations" : "/compte/reservations");
    return r;
  });
}

export async function reviewAction(bookingId: string, input: { rating: number; comment: string }) {
  return runAction(async () => {
    const u = await requireUser();
    await social.createReview(uuid.parse(bookingId), u.id, social.reviewSchema.parse(input));
    revalidatePath(`/compte/reservations/${bookingId}`);
    return true;
  });
}

export async function incidentAction(bookingId: string, form: FormData) {
  return runAction(async () => {
    const u = await requireUser();
    await rateLimit(`incident:${u.id}`, 10, 3600);
    const data = social.incidentSchema.parse({ type: form.get("type"), description: form.get("description"), occurredAt: form.get("occurredAt") || null });
    const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 5);
    await social.declareIncident(u.id, uuid.parse(bookingId), data, photos);
    return true;
  });
}

export async function openBookingConversationAction(bookingId: string) {
  return runAction(async () => {
    const u = await requireUser();
    const { db } = await import("@/server/db");
    const [b] = await db()`select vehicle_id, client_id, owner_id from cx.bookings where id = ${uuid.parse(bookingId)} and (client_id = ${u.id} or owner_id = ${u.id})`;
    if (!b) throw new AppError("BOOKING_NOT_FOUND", 404);
    const [existing] = await db()`select id from cx.conversations where client_id = ${b.client_id} and owner_id = ${b.owner_id} and vehicle_id = ${b.vehicle_id}`;
    if (existing) return existing.id as string;
    if (b.client_id !== u.id) {
      const [c] = await db()`insert into cx.conversations(vehicle_id, booking_id, client_id, owner_id) values (${b.vehicle_id}, ${bookingId}, ${b.client_id}, ${b.owner_id}) returning id`;
      return c.id as string;
    }
    return social.openConversation(u.id, b.vehicle_id, bookingId);
  });
}

export async function sendMessageAction(conversationId: string, body: string) {
  return runAction(async () => {
    const u = await requireUser();
    await social.sendMessage(u.id, uuid.parse(conversationId), body);
    revalidatePath(`/compte/messages/${conversationId}`);
    return true;
  });
}

export async function updateProfileAction(input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireUser();
    await social.updateProfile(u.id, social.profileSchema.parse(input));
    revalidatePath("/compte/profil");
    return true;
  });
}

export async function changePasswordAction(current: string, next: string) {
  return runAction(async () => {
    const u = await requireUser();
    await rateLimit(`pwd:${u.id}`, 10, 3600);
    await changePassword(u.id, current, passwordSchema.parse(next), (await sessionToken()) || undefined);
    return true;
  });
}

export async function logoutOthersAction() {
  return runAction(async () => {
    const u = await requireUser();
    await revokeAllSessions(u.id, (await sessionToken()) || undefined);
    return true;
  });
}

export async function uploadDocumentAction(form: FormData) {
  return runAction(async () => {
    const u = await requireUser();
    await rateLimit(`doc:${u.id}`, 30, 3600);
    const type = String(form.get("type"));
    if (!(PERSONAL_DOCS as readonly string[]).includes(type)) throw new AppError("INVALID_DATA");
    if (type === "business_registration" && !u.isOwner) throw new AppError("INVALID_DATA");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("FILE_REQUIRED");
    const expires = String(form.get("expiresOn") || "") || null;
    const issued = String(form.get("issuedOn") || "") || null;
    const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
    const id = await uploadDocument(u.id, type as DocType, file, null, date.parse(expires));
    if (issued) {
      const { db } = await import("@/server/db");
      await db()`update cx.documents set issued_on = ${date.parse(issued)} where id = ${id} and user_id = ${u.id}`;
    }
    revalidatePath("/compte/documents");
    return id;
  });
}

export async function deleteDocumentAction(id: string) {
  return runAction(async () => {
    const u = await requireUser();
    await deleteDocument(u.id, uuid.parse(id));
    revalidatePath("/compte/documents");
    return true;
  });
}

export async function createTicketAction(input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireUser();
    const id = await social.createTicket(u.id, social.ticketSchema.parse({ ...input, bookingId: input.bookingId || null }));
    revalidatePath("/compte/assistance");
    return id;
  });
}

export async function ticketReplyAction(ticketId: string, body: string) {
  return runAction(async () => {
    const u = await requireUser();
    await social.ticketReply(u.id, uuid.parse(ticketId), body, false);
    revalidatePath(`/compte/assistance/${ticketId}`);
    return true;
  });
}
