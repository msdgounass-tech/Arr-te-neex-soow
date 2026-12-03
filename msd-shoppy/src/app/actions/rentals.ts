"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";

// Location : prix, caution, dates et droits sont vérifiés et calculés en base (migration 33).
export async function requestRentalAction(input: { productId: string; start: string; end: string; quantity: number; phone: string; message: string }): Promise<ActionResult> {
  const p = z.object({ productId: z.uuid(), start: z.iso.date("Choisissez la date de début."), end: z.iso.date("Choisissez la date de fin."),
    quantity: z.number().int().min(1).max(20), phone: z.string().trim().min(9, "Indiquez votre numéro."), message: z.string().max(500) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Demande invalide." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("request_rental", { p_product: p.data.productId, p_start: p.data.start, p_end: p.data.end, p_quantity: p.data.quantity,
    p_phone: p.data.phone, p_message: p.data.message });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/compte/locations");
  return { ok: true, message: "Demande envoyée. Le loueur vous répond par notification." };
}

export async function setRentalStatusAction(id: string, status: "accepted" | "refused" | "returned" | "cancelled"): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Demande introuvable." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_rental_status", { p_id: id, p_status: status });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/locations"); revalidatePath("/compte/locations");
  return { ok: true, message: { accepted: "Demande acceptée.", refused: "Demande refusée.", returned: "Location terminée.", cancelled: "Demande annulée." }[status] };
}
