import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { MessageForm } from "@/components/messages/MessageForm";
import { formatDate } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Conversation", robots: { index: false } };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/messages/${id}`);
  const sb = await supabaseServer();
  const [{ data: c }, { data: msgs }] = await Promise.all([
    sb.from("conversations").select("id, buyer_id, shop:shops(name, slug), buyer:profiles(full_name), product:products(title, slug)").eq("id", id).maybeSingle(),
    sb.from("messages").select("id, sender_role, body, created_at").eq("conversation_id", id).order("created_at")]);
  if (!c) notFound();
  await sb.rpc("mark_conversation_read", { p_conversation: id });
  const conv = c as unknown as { buyer_id: string; shop: { name: string; slug: string }; buyer: { full_name: string | null } | null; product: { title: string; slug: string } | null };
  const me = conv.buyer_id === user.id ? "acheteur" : "vendeur";
  return (
    <div className="container-page max-w-2xl py-5">
      <Link href="/messages" className="inline-flex min-h-10 items-center gap-1 text-sm text-slate"><Icon name="chevron-left" size={16} /> Messages</Link>
      <h1 className="mt-2 text-xl font-bold">{me === "acheteur" ? conv.shop.name : conv.buyer?.full_name || "Client"}</h1>
      {conv.product && <Link href={`/p/${conv.product.slug}`} className="link text-sm">{conv.product.title}</Link>}
      <ol className="mt-4 space-y-2">{(msgs ?? []).map((m) => {
        const own = m.sender_role === me;
        return (
          <li key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${own ? "ml-auto bg-ink text-white" : m.sender_role === "shoppy_ai" ? "border border-orange/40 bg-orange-soft/50" : "border border-line bg-white"}`}>
            {m.sender_role === "shoppy_ai" && <span className="mb-0.5 block text-xs font-semibold text-orange-text">Shoppy AI, pour {conv.shop.name}</span>}
            <p className="whitespace-pre-line break-words">{m.body}</p>
            <span className={`mt-1 block text-[11px] ${own ? "text-white/60" : "text-slate"}`}>{formatDate(m.created_at, true)}</span></li>); })}</ol>
      <div className="mt-4"><MessageForm conversation={id} seller={me === "vendeur"}
        lastClientMessage={[...(msgs ?? [])].reverse().find((m) => m.sender_role === "acheteur")?.body ?? ""} /></div>
    </div>
  );
}
