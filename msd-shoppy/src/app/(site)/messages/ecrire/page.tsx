import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { MessageForm } from "@/components/messages/MessageForm";

export const metadata: Metadata = { title: "Écrire au vendeur", robots: { index: false } };

export default async function WritePage({ searchParams }: { searchParams: Promise<{ b?: string; p?: string }> }) {
  const { b, p } = await searchParams;
  const user = await getUser();
  if (!user) redirect(`/connexion?suite=${encodeURIComponent(`/messages/ecrire?b=${b ?? ""}${p ? `&p=${p}` : ""}`)}`);
  if (!b || !/^[0-9a-f-]{36}$/.test(b)) notFound();
  const sb = await supabaseServer();
  const [{ data: shop }, { data: product }, { data: existing }] = await Promise.all([
    sb.from("shops").select("id, name").eq("id", b).maybeSingle(),
    p ? sb.from("products").select("id, title").eq("id", p).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("conversations").select("id").eq("shop_id", b).eq("buyer_id", user.id).maybeSingle()]);
  if (!shop) notFound();
  if (existing && !p) redirect(`/messages/${existing.id}`);
  return (
    <div className="container-page max-w-2xl py-6">
      <h1 className="text-xl font-bold">Écrire à {shop.name}</h1>
      {product && <p className="mt-1 text-sm text-slate">À propos de : {product.title}</p>}
      <div className="mt-4"><MessageForm shop={shop.id} product={product?.id} placeholder="Bonjour, est-ce disponible ?" /></div>
    </div>
  );
}
