import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { listCities } from "@/server/services/vehicles";
import { activePartners, activePolicies } from "@/server/services/owner";
import { PageTitle } from "@/components/layout/DashboardNav";
import { VehicleForm } from "@/components/owner/VehicleForm";
import { Icon } from "@/components/ui/Icon";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "vehicleForm.newTitle"), robots: { index: false } };
}

export default async function NewVehiclePage() {
  await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  const [cities, partners, policies] = await Promise.all([listCities(), activePartners(), activePolicies()]);
  return (
    <>
      <Link href="/proprietaire/vehicules" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><Icon name="chevronLeft" size={16} /> {t("vehicleEdit.back")}</Link>
      <PageTitle title={t("vehicleForm.newTitle")} subtitle={t("vehicleForm.newSubtitle")} />
      <VehicleForm vehicleId={null} initial={null} cities={cities} partners={partners as never} policies={policies as never} />
    </>
  );
}
