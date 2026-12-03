import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { AdminButton } from "@/components/admin/AdminButton";
import { moderateClassifiedAction } from "@/app/actions/classifieds";
import { CL_COLUMNS, CL_KINDS, clCategory, type Classified } from "@/lib/classifieds";

export const metadata = { title: "Petites annonces" };

export default async function AdminClassifiedsPage() {
  const sb = await supabaseServer();
  const [{ data: pending }, { data: recent }] = await Promise.all([
    sb.from("classifieds").select(CL_COLUMNS).eq("status", "pending").order("created_at").limit(100),
    sb.from("classifieds").select(CL_COLUMNS).neq("status", "pending").order("created_at", { ascending: false }).limit(50)]);
  const Row = ({ c }: { c: Classified }) => (
    <li className="card space-y-2 p-4">
      <p className="text-xs text-slate">{CL_KINDS[c.kind]} · {clCategory(c.category).label} · {c.region} · {new Date(c.created_at).toLocaleString("fr-FR")}{c.flags?.length ? ` · termes signalés : ${c.flags.join(", ")}` : ""}</p>
      <Link href={`/petites-annonces/${c.id}`} className="font-semibold hover:underline">{c.title}</Link>
      <p className="whitespace-pre-line text-sm text-slate">{c.body}</p>
      {c.images?.length ? <div className="flex gap-2">{c.images.map((u) => (
        // eslint-disable-next-line @next/next/no-img-element
        <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="" width={88} height={88} className="h-22 w-22 rounded-xl object-cover" /></a>))}</div> : null}
      <div className="flex flex-wrap gap-2">
        {c.status !== "published" && <AdminButton tone="primary" label="Publier" action={moderateClassifiedAction.bind(null, c.id, "publish")} />}
        {c.status !== "hidden" && <AdminButton tone="danger" label="Retirer" confirmText="Retirer cette annonce ? L'auteur sera prévenu." action={moderateClassifiedAction.bind(null, c.id, "hide")} />}
      </div>
    </li>);
  return (
    <div className="space-y-6">
      <PageTitle title="Petites annonces" subtitle="Les annonces contenant un terme à risque attendent votre décision. Les autres sont en ligne et peuvent être retirées." />
      <section><h2 className="mb-2 font-semibold">À vérifier ({pending?.length ?? 0})</h2>
        {pending?.length ? <ul className="space-y-3">{(pending as Classified[]).map((c) => <Row key={c.id} c={c} />)}</ul> : <p className="text-sm text-slate">Rien à vérifier.</p>}</section>
      <section><h2 className="mb-2 font-semibold">Récentes</h2>
        <ul className="space-y-3">{((recent ?? []) as Classified[]).map((c) => <Row key={c.id} c={c} />)}</ul></section>
    </div>
  );
}
