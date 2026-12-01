import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { AdminButton } from "@/components/admin/AdminButton";
import { setClassifiedStatusAction } from "@/app/actions/classifieds";
import { CL_COLUMNS, CL_KINDS, type Classified } from "@/lib/classifieds";

export const metadata: Metadata = { title: "Mes petites annonces", robots: { index: false } };

const STATE: Record<string, string> = { published: "En ligne", pending: "En vérification", hidden: "Retirée par l'équipe", closed: "Clôturée" };

export default async function MyClassifiedsPage() {
  const user = await requireUser("/compte/annonces");
  const sb = await supabaseServer();
  const { data } = await sb.from("classifieds").select(CL_COLUMNS).eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as Classified[];
  return (
    <div className="container-page max-w-2xl space-y-4 py-6 md:py-10">
      <PageTitle title="Mes petites annonces" back="/compte" action={<Link href="/petites-annonces/nouvelle" className="btn btn-sm btn-primary press">Nouvelle annonce</Link>} />
      {rows.length === 0 && <div className="card p-6 text-center"><p>Vous n'avez pas encore publié d'annonce.</p><Link href="/petites-annonces/nouvelle" className="btn btn-primary press mt-3">Publier une annonce</Link></div>}
      <ul className="space-y-3">{rows.map((c) => {
        const expired = c.expires_at ? new Date(c.expires_at) < new Date() : false;
        return (
          <li key={c.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/petites-annonces/${c.id}`} className="min-w-0"><b className="block">{c.title}</b>
                <span className="text-xs text-slate">{CL_KINDS[c.kind]} · {expired && c.status === "published" ? "Expirée" : STATE[c.status ?? ""]}{c.expires_at && !expired && c.status === "published" ? ` · jusqu'au ${new Date(c.expires_at).toLocaleDateString("fr-FR")}` : ""}</span></Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(c.status === "closed" || (c.status === "published" && expired) || c.status === "published") && <AdminButton label="Prolonger 30 jours" action={setClassifiedStatusAction.bind(null, c.id, "renew")} />}
              {(c.status === "published" || c.status === "pending") && <AdminButton tone="danger" label="Clôturer" confirmText="Clôturer cette annonce ? Elle ne sera plus visible." action={setClassifiedStatusAction.bind(null, c.id, "close")} />}
            </div>
          </li>);
      })}</ul>
    </div>
  );
}
