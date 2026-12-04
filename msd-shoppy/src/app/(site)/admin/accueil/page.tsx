import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getCategories, getDomains } from "@/lib/queries";
import { PageTitle, Pill } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";
import { ActionForm } from "@/components/account/forms";
import { AdminButton } from "@/components/admin/AdminButton";
import { moveNicheAction, saveNicheAction, toggleNicheAction } from "@/app/actions/admin-control";
import type { Category, Domain } from "@/lib/types";

export const metadata = { title: "Accueil du site" };

type Row = { id: string; key: string; label: string; image_url: string; target_type: "trending" | "domain" | "category" | "link"; target_value: string | null; position: number; active: boolean };
const TYPES: Record<Row["target_type"], string> = { trending: "Produits tendance", domain: "Univers", category: "Catégorie", link: "Page du site" };

function NicheFields({ n, domains, categories }: { n?: Row; domains: Domain[]; categories: Category[] }) {
  const p = n ? `-${n.id}` : "";
  return (<>
    {n && <input type="hidden" name="id" value={n.id} />}
    {n && <input type="hidden" name="image_url" value={n.image_url} />}
    <div className="grid gap-3 sm:grid-cols-2">
      <div><label className="label" htmlFor={`label${p}`}>Nom affiché</label><input id={`label${p}`} name="label" maxLength={40} required defaultValue={n?.label} className="field" /></div>
      <div><label className="label" htmlFor={`img${p}`}>{n ? "Changer l'image (facultatif)" : "Image (carrée, 2 Mo max)"}</label>
        <input id={`img${p}`} name="image" type="file" accept="image/webp,image/jpeg,image/png" className="field !py-2 text-sm" /></div>
      <div><label className="label" htmlFor={`tt${p}`}>Ouvre</label><select id={`tt${p}`} name="target_type" defaultValue={n?.target_type ?? "domain"} className="field">
        {Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <div><label className="label" htmlFor={`tv${p}`}>Destination</label>
        <input id={`tv${p}`} name="target_value" list="niche-targets" defaultValue={n?.target_value ?? ""} className="field" placeholder="univers, catégorie ou /page" />
        <p className="hint">Univers ou catégorie : choisissez dans la liste. Page : commence par /.</p></div>
    </div>
  </>);
}

export default async function AdminHomePage() {
  const sb = await supabaseServer();
  const [{ data }, domains, categories] = await Promise.all([sb.from("home_niches").select("*").order("position").order("label"), getDomains(), getCategories()]);
  const rows = (data ?? []) as Row[];
  const name = (n: Row) => n.target_type === "domain" ? domains.find((d) => d.slug === n.target_value)?.name
    : n.target_type === "category" ? categories.find((c) => c.slug === n.target_value)?.name : n.target_value;
  return (
    <div className="space-y-6">
      <PageTitle title="Accueil du site" subtitle="Les cases de l'accueil : nom, image, page ouverte, ordre et visibilité. Les bannières se gèrent dans « Annonces »." />
      <datalist id="niche-targets">
        {domains.map((d) => <option key={`d${d.id}`} value={d.slug}>{`Univers : ${d.name}`}</option>)}
        {categories.map((c) => <option key={`c${c.id}`} value={c.slug}>{`Catégorie : ${c.name}`}</option>)}
      </datalist>
      <p className="rounded-xl bg-mist p-3 text-sm text-slate"><Icon name="info" size={14} className="mr-1 inline" />Les 2 premières cases restent toujours en tête ; les suivantes s'adaptent ensuite aux habitudes de chaque visiteur. « Annonces » et « Location » sont ajoutées automatiquement à la fin. <Link href="/" className="link">Voir l'accueil</Link></p>

      <ul className="grid gap-3 lg:grid-cols-2">{rows.map((n, i) => (
        <li key={n.id} className={`card p-4 ${n.active ? "" : "opacity-70"}`}>
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={n.image_url} alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl bg-[#f4f6f8] object-cover" />
            <div className="min-w-0 flex-1"><b className="block truncate">{i + 1}. {n.label}</b>
              <span className="text-xs text-slate">{TYPES[n.target_type]}{name(n) ? ` : ${name(n)}` : ""}</span>
              <div className="mt-1 flex gap-1.5">{!n.active && <Pill tone="warning">Masquée</Pill>}{i < 2 && <Pill tone="orange">Fixe en tête</Pill>}</div></div>
            <div className="flex flex-col gap-1">
              <AdminButton label="↑" action={moveNicheAction.bind(null, n.id, -1)} />
              <AdminButton label="↓" action={moveNicheAction.bind(null, n.id, 1)} />
            </div>
          </div>
          <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-orange-text">Modifier</summary>
            <ActionForm action={saveNicheAction} submitLabel="Enregistrer" className="mt-3 space-y-3"><NicheFields n={n} domains={domains} categories={categories} /></ActionForm>
            <div className="mt-2"><AdminButton label={n.active ? "Masquer de l'accueil" : "Afficher sur l'accueil"} tone={n.active ? "danger" : "primary"} action={toggleNicheAction.bind(null, n.id, !n.active)} /></div>
          </details>
        </li>))}</ul>

      <section className="card p-5"><h2 className="mb-3 font-semibold">Ajouter une case</h2>
        <ActionForm action={saveNicheAction} submitLabel="Ajouter à l'accueil" className="space-y-3"><NicheFields domains={domains} categories={categories} /></ActionForm></section>
    </div>
  );
}
