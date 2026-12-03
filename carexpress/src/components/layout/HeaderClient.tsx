"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { Logo } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n/client";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { logoutAction } from "@/app/actions";

type Props = {
  user: { name: string; isOwner: boolean; isAdmin: boolean; verified: boolean } | null;
  counts: { notifications: number; messages: number };
};

function Dot({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[10px] font-extrabold text-white ring-2 ring-white">
      {n > 9 ? "9+" : n}
    </span>
  );
}

export function HeaderClient({ user, counts }: Props) {
  const { t } = useI18n();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); setMenu(false); }, [pathname]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  useEffect(() => { document.body.style.overflow = open ? "hidden" : ""; }, [open]);

  const links = [
    { href: "/voitures", label: t("nav.cars") },
    { href: "/#comment-ca-marche", label: t("nav.howItWorks") },
    { href: "/devenir-partenaire", label: t("nav.becomeOwner") },
    { href: "/aide", label: t("nav.help") },
  ];
  const active = (href: string) => href !== "/" && !href.startsWith("/#") && pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-white/90 backdrop-blur-md">
      <div className="cx-gradient-bar" aria-hidden="true" />
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
        {t("nav.skip")}
      </a>
      <div className="container-cx flex h-[68px] items-center gap-4">
        <Logo />
        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Principal">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={clsx("rounded-full px-3.5 py-2 text-[0.92rem] font-semibold transition", active(l.href) ? "bg-brand-50 text-brand-700" : "text-ink-2 hover:bg-surface hover:text-ink")}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden md:block"><LanguageSwitcher compact /></div>
          {user ? (
            <>
              <Link href="/compte/messages" className="relative grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-surface" aria-label={t("nav.messages")}>
                <Icon name="chat" />
                <Dot n={counts.messages} />
              </Link>
              <Link href="/compte/notifications" className="relative grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-surface" aria-label={t("nav.notifications")}>
                <Icon name="bell" />
                <Dot n={counts.notifications} />
              </Link>
              <div className="relative hidden sm:block" ref={menuRef}>
                <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 hover:border-ink/30">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-xs font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
                  <span className="max-w-[120px] truncate text-sm font-bold text-ink">{user.name.split(" ")[0]}</span>
                  <Icon name="chevronDown" size={16} />
                </button>
                {menu && (
                  <div className="animate-rise absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-white p-1.5 shadow-lift">
                    <MenuLink href="/compte" icon="user" label={t("nav.account")} />
                    <MenuLink href="/compte/reservations" icon="calendar" label={t("nav.bookings")} />
                    <MenuLink href="/compte/favoris" icon="heart" label={t("nav.favorites")} />
                    <div className="my-1 h-px bg-line" />
                    <MenuLink href={user.isOwner ? "/proprietaire" : "/proprietaire/activer"} icon="car" label={t("nav.ownerSpace")} />
                    {user.isAdmin && <MenuLink href="/admin" icon="shield" label={t("nav.admin")} />}
                    <div className="my-1 h-px bg-line" />
                    <form action={logoutAction}>
                      <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger hover:bg-danger-50">
                        <Icon name="logout" size={18} /> {t("nav.logout")}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link href="/connexion" className="btn btn-ghost btn-sm hidden sm:inline-flex">{t("nav.login")}</Link>
              <Link href="/inscription" className="btn btn-primary btn-sm hidden sm:inline-flex">{t("nav.signup")}</Link>
            </>
          )}
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-surface lg:hidden" onClick={() => setOpen(true)} aria-label={t("nav.menu")} aria-expanded={open}>
            <Icon name="menu" />
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-ink/40" aria-label={t("common.close")} onClick={() => setOpen(false)} />
          <div className="animate-rise absolute inset-y-0 right-0 flex w-[min(360px,88vw)] flex-col overflow-y-auto bg-white p-5 shadow-lift">
            <div className="flex items-center justify-between">
              <Logo />
              <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface" onClick={() => setOpen(false)} aria-label={t("common.close")}>
                <Icon name="x" />
              </button>
            </div>
            <nav className="mt-6 grid gap-1">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="rounded-xl px-3 py-3 text-base font-bold text-ink hover:bg-surface">{l.label}</Link>
              ))}
            </nav>
            <div className="my-4 h-px bg-line" />
            {user ? (
              <div className="grid gap-1">
                <MenuLink href="/compte" icon="user" label={t("nav.account")} />
                <MenuLink href="/compte/reservations" icon="calendar" label={t("nav.bookings")} />
                <MenuLink href="/compte/favoris" icon="heart" label={t("nav.favorites")} />
                <MenuLink href={user.isOwner ? "/proprietaire" : "/proprietaire/activer"} icon="car" label={t("nav.ownerSpace")} />
                {user.isAdmin && <MenuLink href="/admin" icon="shield" label={t("nav.admin")} />}
                <form action={logoutAction}>
                  <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger hover:bg-danger-50">
                    <Icon name="logout" size={18} /> {t("nav.logout")}
                  </button>
                </form>
              </div>
            ) : (
              <div className="grid gap-2">
                <Link href="/inscription" className="btn btn-primary">{t("nav.signup")}</Link>
                <Link href="/connexion" className="btn btn-outline">{t("nav.login")}</Link>
              </div>
            )}
            <div className="mt-auto pt-6">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{t("nav.language")}</p>
              <LanguageSwitcher />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function MenuLink({ href, icon, label }: { href: string; icon: string; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface">
      <Icon name={icon} size={18} className="text-muted" /> {label}
    </Link>
  );
}
