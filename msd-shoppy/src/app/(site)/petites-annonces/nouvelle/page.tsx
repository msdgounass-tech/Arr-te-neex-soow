import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getRegions } from "@/lib/queries";
import { PageTitle } from "@/components/ui/bits";
import { ClassifiedForm } from "@/components/classifieds/ClassifiedForm";

export const metadata: Metadata = { title: "Publier une petite annonce", robots: { index: false } };

export default async function NewClassifiedPage() {
  await requireUser("/petites-annonces/nouvelle");
  const regions = (await getRegions()).map((r) => r.name);
  return (
    <div className="container-page max-w-2xl py-6 md:py-10">
      <PageTitle title="Publier une petite annonce" subtitle="Gratuit. Décrivez ce que vous cherchez ou ce que vous proposez." back="/petites-annonces" />
      <ClassifiedForm regions={regions} />
    </div>
  );
}
