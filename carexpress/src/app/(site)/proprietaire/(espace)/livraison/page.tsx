import type { Metadata } from "next";
import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { deliveryZones } from "@/server/services/social";
import { listCities } from "@/server/services/vehicles";
import { PageTitle } from "@/components/layout/DashboardNav";
import { DeliveryZoneForm, RemoveZone } from "@/components/owner/DeliveryZones";
import { money } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "deliveryPage.title"), robots: { index: false } };
}

export default async function DeliveryPage() {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `deliveryPage.${k}`);
  const [zones, cities] = await Promise.all([deliveryZones(user.id), listCities()]);
  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0">
          {zones.length === 0 ? <p className="rounded-2xl bg-surface p-5 text-sm text-muted">{t("empty")}</p> : (
            <ul className="card divide-y divide-line">
              {zones.map((z) => (
                <li key={z.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1"><p className="font-semibold">{z.city_name}{z.zone_name ? ` – ${z.zone_name}` : ` · ${t("allCity")}`}</p></div>
                  <span className="font-bold">{z.fee > 0 ? money(z.fee, locale) : t("free")}</span>
                  <RemoveZone id={z.id} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <DeliveryZoneForm cities={cities.map((c) => ({ id: c.id, name: c.name, zones: c.zones.map((z) => ({ id: z.id, name: z.name })) }))} />
      </div>
    </>
  );
}
