"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, readLang, type Key, type Lang } from "@/lib/i18n";
import { useCart } from "@/lib/store/cart";
import { Icon } from "@/components/ui/Icon";

const ITEMS = [
  { href: "/", label: "Accueil", key: "nav_home", icon: "home", tour: undefined },
  { href: "/ventes-flash", label: "Flash", key: "nav_flash", icon: "bolt", tour: "flash" },
  { href: "/vendre", label: "Vendre", key: "nav_sell", icon: "store", tour: "vendre" },
  { href: "/panier", label: "Panier", key: "nav_cart", icon: "cart", tour: "panier" },
  { href: "/compte", label: "Compte", key: "nav_account", icon: "user", tour: "compte" },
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
  const count = useCart().reduce((n, l) => n + l.quantity, 0);
  const isActive = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/") || (href === "/vendre" && path.startsWith("/vendeur")) || (href === "/panier" && (path.startsWith("/compte/commandes") || path.startsWith("/suivi") || path.startsWith("/commande")));
  return (
    <nav aria-label="Navigation" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-white md:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {ITEMS.map((it) => {
          const active = isActive(it.href);
          return (
            <li key={it.href}>
              <Link href={it.href} data-tour={it.tour} aria-current={active ? "page" : undefined}
                className={`press group relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] [-webkit-tap-highlight-color:transparent] ${active ? "font-semibold text-orange-text" : "font-medium text-slate"}`}>
                <span className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-150 group-active:bg-orange-soft ${active ? "bg-orange-soft/70" : ""}`}>
                  <Icon name={it.icon} size={23} filled={active && it.icon === "bolt"} strokeWidth={active ? 2.2 : 1.8} />
                  {it.icon === "cart" && count > 0 && <span className="absolute right-2 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-orange-strong px-1 text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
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
