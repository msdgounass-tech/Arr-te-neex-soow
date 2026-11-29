"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, readLang, type Key } from "@/lib/i18n";
import { Icon } from "@/components/ui/Icon";
import { useCart } from "@/lib/store/cart";

const ITEMS = [
  { href: "/", label: "Accueil", key: "nav_home", icon: "home" },
  { href: "/favoris", label: "Favoris", key: "nav_favorites", icon: "heart" },
  { href: "/vendre", label: "Vendre", key: "nav_sell", icon: "plus-square" },
  { href: "/panier", label: "Panier", key: null, icon: "cart" },
  { href: "/compte", label: "Compte", key: "nav_account", icon: "user" },
] as const;

/** Barre de navigation mobile, plate et lisible (5 entrées, aucune touche flottante). */
export function BottomNav() {
  const [lang, setLang] = useState<"fr" | "wo">("fr");
  useEffect(() => { setLang(readLang(document.cookie.match(/(?:^|; )lang=(\w+)/)?.[1])); }, []);
  const path = usePathname();
  const count = useCart().reduce((n, l) => n + l.quantity, 0);
  const isActive = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/") || (href === "/vendre" && path.startsWith("/vendeur"));
  return (
    <nav aria-label="Navigation" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-white md:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {ITEMS.map((it) => {
          const active = isActive(it.href);
          return (
            <li key={it.href}>
              <Link href={it.href} aria-current={active ? "page" : undefined}
                className={`press relative flex h-full flex-col items-center justify-center gap-1 text-[11px] ${active ? "font-semibold text-orange-text" : "font-medium text-slate"}`}>
                <span className="relative">
                  <Icon name={it.icon} size={23} filled={active && it.icon === "heart"} strokeWidth={active ? 2.2 : 1.8} />
                  {it.icon === "cart" && count > 0 && <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-orange-strong px-1 text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
                </span>
                {lang === "wo" && it.key ? t("wo", it.key as Key) : it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
