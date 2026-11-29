import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };
type Row = { id: string; buyer_id: string; buyer_unread: number; seller_unread: number; last_message_at: string;
  shop: { name: string; owner_id: string } | null; buyer: { full_name: string | null } | null; product: { title: string } | null;
  messages: { body: string; sender_role: string }[] };

export default async function MessagesPage() {
  const user = await requireUser("/messages");
  const sb = await supabaseServer();
  const { data } = await sb.from("conversations").select("id, buyer_id, buyer_unread, seller_unread, last_message_at, shop:shops(name, owner_id), buyer:profiles(full_name), product:products(title), messages(body, sender_role, created_at)")
    .order("last_message_at", { ascending: false }).order("created_at", { referencedTable: "messages", ascending: false }).limit(1, { referencedTable: "messages" }).limit(100);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div className="container-page max-w-2xl py-6">
      <h1 className="mb-4 text-2xl font-bold">Messages</h1>
      {!rows.length ? <p className="rounded-2xl border border-line p-6 text-center text-slate">Aucune conversation. Sur une fiche produit, touchez « Écrire au vendeur ».</p> : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">{rows.map((r) => {
          const mine = r.buyer_id === user.id; const unread = mine ? r.buyer_unread : r.seller_unread; const last = r.messages[0];
          return (
            <li key={r.id}><Link href={`/messages/${r.id}`} className="press flex items-start gap-3 bg-white p-4 hover:bg-mist">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-orange-soft font-bold text-orange-text">{(mine ? r.shop?.name : r.buyer?.full_name || "C")?.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2"><b className="truncate">{mine ? r.shop?.name : r.buyer?.full_name || "Client"}</b><span className="shrink-0 text-xs text-slate">{formatDate(r.last_message_at)}</span></span>
                {r.product && <span className="block truncate text-xs text-slate">{r.product.title}</span>}
                <span className={`block truncate text-sm ${unread ? "font-semibold text-ink" : "text-slate"}`}>{last?.sender_role === "shoppy_ai" ? "Shoppy AI : " : ""}{last?.body}</span>
              </span>
              {unread > 0 && <span className="mt-1 grid h-5 min-w-5 place-items-center rounded-full bg-orange-strong px-1 text-[11px] font-bold text-white">{unread}</span>}
            </Link></li>); })}</ul>)}
    </div>
  );
}
