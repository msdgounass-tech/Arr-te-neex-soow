import { currentLocale, requireOwnerPage } from "@/server/session";
import { tr } from "@/i18n";
import { unreadCounts } from "@/server/services/social";
import { DashboardNav, DashboardShell } from "@/components/layout/DashboardNav";

export const dynamic = "force-dynamic";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOwnerPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `owner.${k}`);
  const counts = await unreadCounts(user.id);
  const items = [
    { href: "/proprietaire", label: t("dashboard"), icon: "grid", exact: true },
    { href: "/proprietaire/vehicules", label: t("vehicles"), icon: "car" },
    { href: "/proprietaire/reservations", label: t("bookings"), icon: "calendar" },
    { href: "/proprietaire/revenus", label: t("revenue"), icon: "wallet" },
    { href: "/proprietaire/avis", label: t("reviews"), icon: "star" },
    { href: "/proprietaire/livraison", label: t("delivery"), icon: "truck" },
    { href: "/compte/messages", label: t("messages"), icon: "chat", badge: counts.messages },
    { href: "/compte/documents", label: t("documents"), icon: "file" },
    { href: "/compte/assistance", label: t("support"), icon: "lifebuoy" },
    { href: "/compte", label: t("clientSpace"), icon: "user", exact: true },
  ];
  return <DashboardShell nav={<DashboardNav items={items} title={t("title")} />}>{children}</DashboardShell>;
}
