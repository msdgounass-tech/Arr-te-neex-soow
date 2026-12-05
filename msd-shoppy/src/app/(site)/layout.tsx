import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { Footer } from "@/components/layout/Footer";
import { Providers } from "@/components/layout/Providers";
import { SetupNotice } from "@/components/ui/bits";
import { getUser } from "@/lib/auth";
import { cookies } from "next/headers";
import { readLang } from "@/lib/i18n";
import { HydrationBoundary } from "@/components/layout/HydrationBoundary";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import Link from "next/link";
import { NavProgress } from "@/components/layout/NavProgress";
import { supabaseServer } from "@/lib/supabase/server";
import { GuestOrderClaimer } from "@/components/order/GuestOrderClaimer";
import { WelcomeTour } from "@/components/onboarding/WelcomeTour";
import { LogoMark } from "@/components/layout/Logo";

async function unreadCount(userId: string | undefined) {
  if (!userId) return 0;
  const sb = await supabaseServer();
  const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const unread = await unreadCount(user?.id);
  const lang = readLang((await cookies()).get("lang")?.value);
  return (
    <Providers userId={user?.id ?? null}>
      <div className="app-splash" aria-hidden="true">
        <div className="flex flex-col items-center gap-3">
          <span className="splash-logo"><LogoMark size={88} /></span>
          <span className="splash-name font-display text-2xl font-bold tracking-tight">Shoppy <span className="text-[0.8em] font-semibold text-orange-text">by MSD</span></span>
          <span className="mt-2 h-1 w-24 overflow-hidden rounded-full bg-orange-soft"><span className="splash-bar block h-full rounded-full bg-orange" /></span>
        </div>
      </div>
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
        Aller au contenu
      </a>
      <Header signedIn={Boolean(user)} unread={unread} />
      <GuestOrderClaimer signedIn={Boolean(user)} />
      {!isSupabaseConfigured && <SetupNotice />}
      {isDemoMode && (
        <p className="bg-ink px-4 py-1.5 text-center text-[11px] leading-4 text-white/85">
          Démo : boutiques fictives · <Link href="/demo" className="font-semibold text-white underline-offset-2 hover:underline">Essayer</Link>
        </p>
      )}
      <main id="contenu" className="pb-24 md:pb-0"><HydrationBoundary>{children}</HydrationBoundary></main>
      <Footer lang={lang} />
      <BottomNav />
      <NavProgress />
      <WelcomeTour />
    </Providers>
  );
}
