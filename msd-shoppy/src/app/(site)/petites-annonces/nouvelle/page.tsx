import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getRegions } from "@/lib/queries";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ClassifiedForm } from "@/components/classifieds/ClassifiedForm";

export const metadata: Metadata = { title: "Publier une petite annonce", robots: { index: false } };

export default async function NewClassifiedPage() {
  await requireUser("/petites-annonces/nouvelle");
  const [regions, { data: left }] = await Promise.all([getRegions().then((r) => r.map((x) => x.name)), (await supabaseServer()).rpc("my_classifieds_left")]);
  const remaining = typeof left === "number" ? left : 5;
  return (
    <div className="container-page max-w-2xl py-6 md:py-10">
      <PageTitle title="Publier une petite annonce" subtitle="5 annonces gratuites par mois. Décrivez ce que vous cherchez ou ce que vous proposez." back="/petites-annonces" />
      <p className={`mb-4 rounded-xl p-3 text-sm ${remaining ? "bg-orange-soft text-orange-text" : "bg-warning-soft text-warning"}`}>
        {remaining ? `Il vous reste ${remaining} annonce${remaining > 1 ? "s" : ""} gratuite${remaining > 1 ? "s" : ""} ce mois-ci.` : "Vous avez utilisé vos 5 annonces gratuites de ce mois. Vous pourrez en publier de nouvelles le 1er du mois prochain."}
      </p>
      {remaining > 0 && <ClassifiedForm regions={regions} />}
    </div>
  );
}
