import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { unreadCounts } from "@/server/services/social";
import { DashboardNav, DashboardShell } from "@/components/layout/DashboardNav";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `account.${k}`);
  const counts = await unreadCounts(user.id);
  const items = [
    { href: "/compte", label: t("overview"), icon: "grid", exact: true },
    { href: "/compte/reservations", label: t("bookings"), icon: "calendar" },
    { href: "/compte/messages", label: t("messages"), icon: "chat", badge: counts.messages },
    { href: "/compte/notifications", label: t("notifications"), icon: "bell", badge: counts.notifications },
    { href: "/compte/favoris", label: t("favorites"), icon: "heart" },
    { href: "/compte/documents", label: t("documents"), icon: "file" },
    { href: "/compte/profil", label: t("profile"), icon: "user" },
    { href: "/compte/assistance", label: t("support"), icon: "lifebuoy" },
  ];
  return <DashboardShell nav={<DashboardNav items={items} title={t("title")} />}>{children}</DashboardShell>;
}
