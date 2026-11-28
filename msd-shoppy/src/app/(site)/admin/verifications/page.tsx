import { supabaseServer } from "@/lib/supabase/server";
import { AdminButton } from "@/components/admin/AdminButton";
import { decideVerificationAction } from "@/app/actions/admin";
import { EmptyState, PageTitle, Pill } from "@/components/ui/bits";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Vérifications d'identité" };
const DOC: Record<string, string> = { cni: "Carte d'identité", passeport: "Passeport", ninea: "NINEA" };

export default async function VerificationsPage() {
  const sb = await supabaseServer();
  const { data } = await sb.from("shop_verifications").select("shop_id, legal_name, id_type, id_last4, document_path, status, submitted_at, shop:shops(name, slug)").order("submitted_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as unknown as { shop_id: string; legal_name: string; id_type: string; id_last4: string; document_path: string; status: string; submitted_at: string; shop: { name: string; slug: string } | null }[];
  const links = await Promise.all(rows.map(async (r) => r.status === "pending"
    ? (await sb.storage.from("kyc").createSignedUrl(r.document_path.replace(/^kyc\//, ""), 600)).data?.signedUrl ?? null : null));
  return (
    <div>
      <PageTitle title="Vérifications d'identité" subtitle="Comparez le nom et les 4 derniers caractères avec le document. Le lien du document expire après 10 minutes." />
      {!rows.length ? <EmptyState icon="shield" title="Aucune demande" /> : (
        <ul className="space-y-3">{rows.map((r, i) => (
          <li key={r.shop_id} className="card space-y-2 p-4">
            <div className="flex items-start justify-between gap-3"><div><b>{r.shop?.name}</b><p className="text-sm text-slate">{r.legal_name} · {DOC[r.id_type]} se terminant par {r.id_last4} · {formatDate(r.submitted_at, true)}</p></div>
              <Pill tone={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status === "approved" ? "Vérifiée" : r.status === "rejected" ? "Refusée" : "À vérifier"}</Pill></div>
            {r.status === "pending" && <div className="flex flex-wrap gap-2">
              {links[i] && <a href={links[i]!} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary press">Voir le document</a>}
              <AdminButton tone="primary" label="Valider l'identité" action={decideVerificationAction.bind(null, r.shop_id, true)} confirmText="Le document correspond-il au nom indiqué ?" />
              <AdminButton tone="danger" label="Refuser" action={decideVerificationAction.bind(null, r.shop_id, false)} confirmText="Refuser cette vérification ?" /></div>}
          </li>))}</ul>)}
    </div>
  );
}
