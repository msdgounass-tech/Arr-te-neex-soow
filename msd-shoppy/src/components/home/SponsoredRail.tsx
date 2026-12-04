"use client";
import { useEffect, useRef } from "react";

function send(ids: string[], kind: "view" | "click") {
  const payload = JSON.stringify({ ids, kind });
  if (kind === "click" && navigator.sendBeacon) { navigator.sendBeacon("/api/sponsored", new Blob([payload], { type: "application/json" })); return; }
  void fetch("/api/sponsored", { method: "POST", headers: { "content-type": "application/json" }, body: payload, keepalive: true }).catch(() => {});
}

/**
 * Suivi des emplacements sponsorisés (les cartes sont rendues par le serveur et passées en enfants) :
 * un affichage compté quand le rail devient visible, un clic quand un produit est ouvert. Aucune donnée personnelle.
 */
export function SponsoredTracker({ campaigns, children }: { campaigns: string[]; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = campaigns.join(",");
  useEffect(() => {
    const el = ref.current; if (!el || !key) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { send(key.split(","), "view"); io.disconnect(); }
    }, { threshold: 0.4 });
    io.observe(el); return () => io.disconnect();
  }, [key]);
  return (
    <div ref={ref} onClickCapture={(e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>("[data-campaign]")?.dataset.campaign;
      if (c && (e.target as HTMLElement).closest("a")) send([c], "click");
    }}>{children}</div>
  );
}
