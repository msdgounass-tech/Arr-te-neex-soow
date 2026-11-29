"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";

export type Announcement = { id: string; title: string; subtitle: string; href: string; emoji: string };

/**
 * Annonces et publicités de l'accueil : défilement automatique toutes les 4 s (même taille et même format de carte),
 * en pause dès que l'on touche la ligne, arrêté si l'utilisateur a demandé de réduire les animations.
 */
export function AnnouncementCarousel({ items }: { items: Announcement[] }) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el || items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let paused = false; let resume: ReturnType<typeof setTimeout> | undefined;
    const pause = () => { paused = true; clearTimeout(resume); resume = setTimeout(() => { paused = false; }, 6000); };
    el.addEventListener("pointerdown", pause); el.addEventListener("touchstart", pause, { passive: true });
    const timer = setInterval(() => {
      if (paused || document.hidden) return;
      const card = el.querySelector("li"); if (!card) return;
      const step = card.getBoundingClientRect().width + 12;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: "smooth" });
    }, 4000);
    return () => { clearInterval(timer); clearTimeout(resume); el.removeEventListener("pointerdown", pause); el.removeEventListener("touchstart", pause); };
  }, [items.length]);
  return (
    <ul ref={row} aria-label="Annonces" className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 md:mx-auto md:max-w-2xl md:px-0">
      {items.map((a) => (
        <li key={a.id} className="w-[82%] shrink-0 snap-start sm:w-[48%]">
          <Link href={a.href} className="press flex h-full items-center gap-3 rounded-2xl bg-white p-4 shadow-[0_8px_24px_-14px_rgb(23_32_51/0.35)]">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true">
              {/^[a-z-]+$/.test(a.emoji) ? <Icon name={a.emoji} size={24} /> : a.emoji ? <span className="text-2xl">{a.emoji}</span> : <Icon name="bell" size={24} />}</span>
            <span className="min-w-0"><b className="block text-[15px] leading-snug">{a.title}</b>{a.subtitle && <span className="mt-0.5 block text-xs leading-snug text-slate">{a.subtitle}</span>}</span>
          </Link>
        </li>))}
    </ul>
  );
}
