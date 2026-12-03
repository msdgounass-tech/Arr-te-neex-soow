import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Droit d'accès et de portabilité (loi sénégalaise n° 2008-12) : export de toutes les données liées au compte connecté,
 * au format JSON. Chaque lecture passe par les règles d'accès de la base ET est filtrée sur l'utilisateur (un compte administrateur
 * n'exporte que ses propres données, jamais celles des autres).
 */
export async function GET(req: Request) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || user.is_anonymous) return NextResponse.json({ error: "Connectez-vous pour télécharger vos données." }, { status: 401 });
  if (!(await rateLimit("order_lookup", clientIp(req.headers)))) return NextResponse.json({ error: "Trop de demandes. Réessayez plus tard." }, { status: 429 });
  const q = async (p: PromiseLike<{ data: unknown }>) => (await p).data ?? null;
  const [profile, addresses, orders, favoriteProducts, favoriteShops, reviews, conversations, claims, notifications, tickets, shop, classifieds, rentals] = await Promise.all([
    q(sb.from("profiles").select("full_name, phone, avatar_url, notify_promotions, created_at").eq("id", user.id).maybeSingle()),
    q(sb.from("addresses").select("recipient_name, phone, region, city, details, is_default, created_at").eq("user_id", user.id)),
    q(sb.from("orders").select("number, status, total, delivery_fee, recipient_name, phone, region, city, address_details, note, payment_method, created_at, completed_at, items:order_items(title, variant_label, quantity, unit_price, line_total), events:order_events(status, created_at)").eq("buyer_id", user.id)),
    q(sb.from("favorite_products").select("product_id, created_at").eq("user_id", user.id)),
    q(sb.from("favorite_shops").select("shop_id, created_at").eq("user_id", user.id)),
    q(sb.from("reviews").select("rating, comment, created_at").eq("buyer_id", user.id)),
    q(sb.from("conversations").select("id, created_at, messages(sender_role, body, created_at)").eq("buyer_id", user.id)),
    q(sb.from("claims").select("reason, status, decision, created_at, messages:claim_messages(author_role, body, created_at)").eq("buyer_id", user.id)),
    q(sb.from("notifications").select("title, body, created_at, read_at").eq("user_id", user.id)),
    q(sb.from("support_tickets").select("category, subject, message, status, created_at").eq("user_id", user.id)),
    q(sb.from("shops").select("name, slug, description, city, region, public_phone, public_whatsapp, public_email, created_at").eq("owner_id", user.id).maybeSingle()),
    q(sb.from("classifieds").select("kind, category, title, body, region, city, budget, status, expires_at, created_at").eq("user_id", user.id)),
    q(sb.from("rental_requests").select("start_date, end_date, quantity, estimated_total, deposit, phone, message, status, created_at, product:products(title)").eq("requester_id", user.id)),
  ]);
  const body = {
    exporte_le: new Date().toISOString(), plateforme: "Shoppy by MSD",
    compte: { id: user.id, email: user.email, cree_le: user.created_at, conditions_acceptees: user.user_metadata?.terms_accepted_at ?? null },
    profil: profile, adresses: addresses, commandes: orders, favoris_produits: favoriteProducts, boutiques_suivies: favoriteShops,
    avis: reviews, conversations, reclamations: claims, notifications, demandes_assistance: tickets, boutique: shop, petites_annonces: classifieds, locations: rentals,
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="shoppy-mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
}
