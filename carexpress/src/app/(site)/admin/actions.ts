"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction } from "@/server/http";
import { clientIp, requireAdmin } from "@/server/session";
import * as A from "@/server/services/admin";
import { cancelBooking } from "@/server/services/bookings";
import { ticketReply } from "@/server/services/social";

const uuid = z.string().uuid();
const done = (path: string) => revalidatePath(path, "layout");

export async function setUserStatusAction(userId: string, status: "active" | "suspended", reason: string) {
  return runAction(async () => {
    const u = await requireAdmin("users");
    await A.setUserStatus(u.id, uuid.parse(userId), z.enum(["active", "suspended"]).parse(status), reason?.slice(0, 500));
    done("/admin/utilisateurs");
    return true;
  });
}

export async function setAdminAction(userId: string, input: { isSuper: boolean; permissions: string[] } | null) {
  return runAction(async () => {
    const u = await requireAdmin("admins");
    const parsed = input ? { isSuper: !!input.isSuper, permissions: z.array(z.enum(A.ADMIN_PERMISSIONS)).parse(input.permissions) } : null;
    await A.setAdmin(u.id, uuid.parse(userId), parsed);
    done("/admin");
    return true;
  });
}

export async function reviewDocumentAction(documentId: string, input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireAdmin("documents");
    await A.reviewDocument(u.id, uuid.parse(documentId), A.reviewDocSchema.parse(input));
    done("/admin/documents");
    return true;
  });
}

export async function approveVehicleAction(vehicleId: string) {
  return runAction(async () => {
    const u = await requireAdmin("vehicles");
    await A.approveVehicle(u.id, uuid.parse(vehicleId));
    done("/admin/annonces");
    return true;
  });
}

export async function rejectVehicleAction(vehicleId: string, reason: string) {
  return runAction(async () => {
    const u = await requireAdmin("vehicles");
    await A.rejectVehicle(u.id, uuid.parse(vehicleId), z.string().trim().min(3).max(500).parse(reason), false);
    done("/admin/annonces");
    return true;
  });
}

export async function suspendVehicleAction(vehicleId: string, reason: string) {
  return runAction(async () => {
    const u = await requireAdmin("vehicles");
    await A.rejectVehicle(u.id, uuid.parse(vehicleId), z.string().trim().min(3).max(500).parse(reason), true);
    done("/admin/annonces");
    return true;
  });
}

export async function setFeaturedAction(vehicleId: string, days: number | string | null) {
  return runAction(async () => {
    const u = await requireAdmin("featured");
    await A.setFeatured(u.id, uuid.parse(vehicleId), days === null ? null : z.coerce.number().int().min(1).max(365).parse(days));
    done("/admin");
    return true;
  });
}

export async function decideFeaturedAction(requestId: string, approve: boolean) {
  return runAction(async () => {
    const u = await requireAdmin("featured");
    await A.decideFeatured(u.id, uuid.parse(requestId), !!approve);
    done("/admin/mises-en-avant");
    return true;
  });
}

export async function moderateReviewAction(reviewId: string, status: "published" | "hidden", note: string) {
  return runAction(async () => {
    const u = await requireAdmin("reviews");
    await A.moderateReview(u.id, uuid.parse(reviewId), z.enum(["published", "hidden"]).parse(status), note?.slice(0, 500));
    done("/admin/avis");
    return true;
  });
}

export async function adminCancelAction(bookingId: string, reason: string, refundOverride: string) {
  return runAction(async () => {
    const u = await requireAdmin("bookings");
    const override = refundOverride.trim() === "" ? null : z.coerce.number().int().min(0).parse(refundOverride);
    const r = await cancelBooking(uuid.parse(bookingId), u.id, "admin", z.string().trim().min(3).max(500).parse(reason), override);
    await A.audit(u.id, "booking.cancel", "booking", bookingId, { reason, refundOverride: override }, await clientIp());
    done("/admin/reservations");
    return r;
  });
}

export async function processRefundAction(refundId: string, success: boolean, reference: string) {
  return runAction(async () => {
    const u = await requireAdmin("payments");
    await A.processRefund(u.id, uuid.parse(refundId), !!success, reference.trim().slice(0, 120));
    done("/admin/paiements");
    return true;
  });
}

export async function recordSettlementAction(input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireAdmin("payouts");
    const id = await A.recordSettlement(u.id, A.settlementSchema.parse(input));
    done("/admin/versements");
    return id;
  });
}

export async function updateIncidentAction(id: string, status: string, notes: string) {
  return runAction(async () => {
    const u = await requireAdmin("disputes");
    await A.updateIncident(u.id, uuid.parse(id), z.enum(["open", "in_review", "resolved", "rejected"]).parse(status), notes.slice(0, 2000));
    done("/admin/litiges");
    return true;
  });
}

export async function handleReportAction(id: string, status: string) {
  return runAction(async () => {
    const u = await requireAdmin("disputes");
    await A.handleReport(u.id, uuid.parse(id), z.enum(["reviewed", "dismissed", "actioned"]).parse(status));
    done("/admin/litiges");
    return true;
  });
}

export async function adminTicketReplyAction(ticketId: string, body: string) {
  return runAction(async () => {
    const u = await requireAdmin("support");
    await ticketReply(u.id, uuid.parse(ticketId), z.string().trim().min(1).max(5000).parse(body), true);
    done("/admin/assistance");
    return true;
  });
}

export async function setTicketStatusAction(ticketId: string, status: string) {
  return runAction(async () => {
    const u = await requireAdmin("support");
    await A.setTicketStatus(u.id, uuid.parse(ticketId), z.enum(["open", "pending", "resolved", "closed"]).parse(status));
    done("/admin/assistance");
    return true;
  });
}

const SETTING_SCHEMAS = {
  commission: A.commissionSettingsSchema,
  deposit: A.depositSettingsSchema,
  booking: A.bookingSettingsSchema,
  platform: A.platformSettingsSchema,
} as const;

export async function updateSettingAction(key: keyof typeof SETTING_SCHEMAS, value: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireAdmin("settings");
    const schema = SETTING_SCHEMAS[z.enum(["commission", "deposit", "booking", "platform"]).parse(key)];
    await A.updateSetting(u.id, key, schema.parse(value));
    done("/");
    return true;
  });
}

export async function updatePolicyAction(slug: string, input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireAdmin("settings");
    await A.updatePolicy(u.id, z.enum(["flexible", "moderate", "strict"]).parse(slug), A.policySchema.parse(input));
    done("/");
    return true;
  });
}

export async function savePartnerAction(id: number | null, input: Record<string, unknown>) {
  return runAction(async () => {
    const u = await requireAdmin("settings");
    const r = await A.savePartner(u.id, id === null ? null : z.coerce.number().int().positive().parse(id), A.partnerSchema.parse(input));
    done("/");
    return r;
  });
}
