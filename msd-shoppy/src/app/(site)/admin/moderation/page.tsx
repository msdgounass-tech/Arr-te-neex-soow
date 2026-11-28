import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { AdminButton } from "@/components/admin/AdminButton";
import { reviewListingAction } from "@/app/actions/admin";
import { EmptyState, PageTitle, Pill } from "@/components/ui/bits";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Annonces à vérifier" };
type Row = { product_id: string; terms: string[]; status: string; requested_at: string; note: string | null;
  product: { title: string; description: string; slug: string } | null; shop: { name: string; slug: string } | null };

export default async function ModerationPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("listing_reviews").select("product_id, terms, status, requested_at, note, product:products(title, description, slug), shop:shops(name, slug)")
    .order("requested_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div>
      <PageTitle title="Annonces à vérifier" subtitle="Annonces bloquées automatiquement à cause d'un terme à risque. Vérifiez avant d'approuver." />
      {!rows.length ? <EmptyState icon="shield" title="Aucune annonce à vérifier" /> : (
        <ul className="space-y-3">{rows.map((r) => (
          <li key={r.product_id} className="card space-y-2 p-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><b className="block">{r.product?.title}</b>
              <span className="text-sm text-slate">{r.shop?.name} · {formatDate(r.requested_at, true)}</span></div>
              <Pill tone={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "approved" ? "Approuvée" : r.status === "rejected" ? "Refusée" : "À vérifier"}</Pill></div>
            <p className="flex flex-wrap gap-1.5 text-xs">{r.terms.map((t) => <span key={t} className="rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger">{t}</span>)}</p>
            <p className="line-clamp-4 whitespace-pre-line text-sm text-slate">{r.product?.description}</p>
            {r.status === "pending" && <div className="flex flex-wrap gap-2">
              <AdminButton tone="primary" label="Approuver et publier" action={reviewListingAction.bind(null, r.product_id, true)} confirmText="Cette annonce respecte-t-elle les règles ?" />
              <AdminButton tone="danger" label="Refuser" action={reviewListingAction.bind(null, r.product_id, false)} confirmText="Refuser cette annonce ? Le vendeur sera prévenu." />
              {r.shop && <Link href={`/b/${r.shop.slug}`} className="btn btn-sm btn-secondary press">Voir la boutique</Link>}</div>}
          </li>))}</ul>)}
    </div>
  );
}
