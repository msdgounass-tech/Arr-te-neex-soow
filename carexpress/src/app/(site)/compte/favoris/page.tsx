import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { favorites } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { VehicleGrid } from "@/components/vehicles/VehicleGrid";
import { EmptyState } from "@/components/ui/Section";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "favoritesPage.title") };
}

export default async function FavoritesPage() {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const items = await favorites(user.id);
  return (
    <>
      <PageTitle title={tr(locale, "favoritesPage.title")} />
      {items.length ? <VehicleGrid items={items} favorites={items.map((i) => i.id)} loggedIn />
        : <EmptyState icon="heart" title={tr(locale, "favoritesPage.empty")} action={<Link href="/voitures" className="btn btn-primary">{tr(locale, "account.findCar")}</Link>} />}
    </>
  );
}
