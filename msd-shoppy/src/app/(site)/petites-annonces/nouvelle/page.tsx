import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getRegions } from "@/lib/queries";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ClassifiedForm } from "@/components/classifieds/ClassifiedForm";

export const metadata: Metadata = { title: "Publier une petite annonce", robots: { index: false } };

export default async function NewClassifiedPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const flash = (await searchParams).type === "flash";
  await requireUser(flash ? "/petites-annonces/nouvelle?type=flash" : "/petites-annonces/nouvelle");
  const [regions, { data: left }] = await Promise.all([getRegions().then((r) => r.map((x) => x.name)), (await supabaseServer()).rpc("my_classifieds_left")]);
  const remaining = typeof left === "number" ? left : 5;
  return (
    <div className="container-page max-w-2xl py-6 md:py-10">
      <PageTitle title={flash ? "Publier une vente flash" : "Publier une petite annonce"} subtitle={flash ? "Sans boutique : vendez un article à prix réduit pendant quelques heures. 5 publications gratuites par mois (annonces et ventes flash)." : "5 publications gratuites par mois (annonces et ventes flash). Décrivez ce que vous cherchez ou ce que vous proposez."} back={flash ? "/ventes-flash" : "/petites-annonces"} />
      <p className={`mb-4 rounded-xl p-3 text-sm ${remaining ? "bg-orange-soft text-orange-text" : "bg-warning-soft text-warning"}`}>
        {remaining ? `Il vous reste ${remaining} publication${remaining > 1 ? "s" : ""} gratuite${remaining > 1 ? "s" : ""} ce mois-ci (annonces et ventes flash).` : "Vous avez utilisé vos 5 annonces gratuites de ce mois. Vous pourrez en publier de nouvelles le 1er du mois prochain."}
      </p>
      {remaining > 0 && <ClassifiedForm regions={regions} initialKind={flash ? "flash" : "demande"} />}
    </div>
  );
}
