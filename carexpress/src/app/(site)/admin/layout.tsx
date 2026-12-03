import { currentLocale, hasPerm, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { DashboardNav, DashboardShell } from "@/components/layout/DashboardNav";
import type { AdminPermission } from "@/server/services/admin";

export const dynamic = "force-dynamic";

const ITEMS: [string, string, string, AdminPermission | null, boolean?][] = [
  ["/admin", "dashboard", "grid", null, true],
  ["/admin/utilisateurs", "users", "users", "users"],
  ["/admin/annonces", "vehicles", "car", "vehicles"],
  ["/admin/documents", "documents", "file", "documents"],
  ["/admin/reservations", "bookings", "calendar", "bookings"],
  ["/admin/paiements", "payments", "card", "payments"],
  ["/admin/versements", "payouts", "wallet", "payouts"],
  ["/admin/litiges", "disputes", "flag", "disputes"],
  ["/admin/avis", "reviews", "star", "reviews"],
  ["/admin/mises-en-avant", "featured", "sparkle", "featured"],
  ["/admin/assistance", "support", "lifebuoy", "support"],
  ["/admin/parametres", "settings", "settings", "settings"],
  ["/admin/administrateurs", "admins", "shield", "admins"],
  ["/admin/journal", "audit", "history", "settings"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  const locale = await currentLocale();
  const items = ITEMS.filter(([, , , p]) => !p || hasPerm(user, p))
    .map(([href, k, icon, , exact]) => ({ href, label: tr(locale, `admin.${k}`), icon, exact }));
  return <DashboardShell nav={<DashboardNav items={items} title={tr(locale, "admin.title")} />}>{children}</DashboardShell>;
}
