"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, readLang, type Key, type Lang } from "@/lib/i18n";
import { Icon } from "@/components/ui/Icon";

const ITEMS = [
  { href: "/", label: "Accueil", key: "nav_home", icon: "home" },
  { href: "/favoris", label: "Favoris", key: "nav_favorites", icon: "heart" },
  { href: "/vendre", label: "Vendre", key: "nav_sell", icon: "store" },
  { href: "/compte/commandes", label: "Commandes", key: "nav_orders", icon: "package" },
  { href: "/compte", label: "Compte", key: "nav_account", icon: "user" },
] as const;

/** Barre de navigation mobile, plate et lisible (5 entrées, aucune touche flottante). */
export function BottomNav() {
  const [lang, setLang] = useState<Lang>("fr");
  useEffect(() => {
    setLang(readLang(document.cookie.match(/(?:^|; )lang=(\w+)/)?.[1]));
    // Safari (iPhone) n'applique l'état « appuyé » (:active) que si la page écoute les touchers.
    const noop = () => {}; document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);
  const path = usePathname();
  const isActive = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/") || (href === "/vendre" && path.startsWith("/vendeur"));
  return (
    <nav aria-label="Navigation" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-white md:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {ITEMS.map((it) => {
          const active = isActive(it.href);
          return (
            <li key={it.href}>
              <Link href={it.href} aria-current={active ? "page" : undefined}
                className={`press group relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] [-webkit-tap-highlight-color:transparent] ${active ? "font-semibold text-orange-text" : "font-medium text-slate"}`}>
                <span className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-150 group-active:bg-orange-soft ${active ? "bg-orange-soft/70" : ""}`}>
                  <Icon name={it.icon} size={23} filled={active && it.icon === "heart"} strokeWidth={active ? 2.2 : 1.8} />
                </span>
                {lang !== "fr" && it.key ? t(lang, it.key as Key) : it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
