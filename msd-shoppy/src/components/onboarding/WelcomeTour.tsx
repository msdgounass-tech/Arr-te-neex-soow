"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Visite guidée des nouveaux visiteurs : une seule fois par appareil, sur l'accueil.
// Le reste de la page est assombri et légèrement flouté ; seul l'élément expliqué reste net, entouré d'orange.
// Animations : voir docs/marketplace/ANIMATIONS.md (classes .tour-* dans src/styles/motion.css).

const KEY = "msd-visite-v1";
const PAD = 6;

type Step = { id: string; title: string; text: string };
const STEPS: Step[] = [
  { id: "recherche", title: "Rechercher", text: "Tapez un produit, une boutique ou une ville. Vous pouvez aussi chercher avec une photo." },
  { id: "flash", title: "Ventes flash", text: "Des prix réduits pendant une durée limitée, fixés par les boutiques." },
  { id: "favoris", title: "Favoris", text: "Touchez le cœur d'un produit pour le retrouver ici plus tard." },
  { id: "panier", title: "Panier", text: "Ajoutez des articles de plusieurs boutiques : chaque boutique reçoit sa propre commande." },
  { id: "compte", title: "Compte", text: "Vos commandes, adresses, messages et réglages. Vous pouvez aussi commander sans compte." },
  { id: "vendre", title: "Vendre", text: "Vous avez un commerce ? Ouvrez votre boutique ou publiez une petite annonce ici." },
];

type Box = { x: number; y: number; w: number; h: number };

function target(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function holePath(b: Box, W: number, H: number) {
  const r = Math.min(16, b.h / 2, b.w / 2);
  const { x, y, w, h } = b;
  return `M0 0H${W}V${H}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}`
    + `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

export function WelcomeTour() {
  const path = usePathname();
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const next = useRef<HTMLButtonElement>(null);

  const finish = useCallback(() => {
    try { localStorage.setItem(KEY, "1"); } catch { /* navigation privée */ }
    setSteps(null);
    if (new URLSearchParams(location.search).has("visite")) history.replaceState(null, "", location.pathname);
  }, []);

  // Démarrage : accueil seulement, une fois par appareil (ou forcé par « ?visite » depuis le pied de page).
  useEffect(() => {
    if (path !== "/") { if (steps) finish(); return; }
    if (steps) return;
    const forced = new URLSearchParams(location.search).has("visite");
    if (!forced) {
      if (navigator.webdriver) return; // outils d'audit automatiques
      try { if (localStorage.getItem(KEY)) return; } catch { return; }
    }
    const wait = document.documentElement.dataset.splash !== undefined ? 1100 : 600;
    const t = setTimeout(() => {
      const list = STEPS.filter((s) => target(s.id));
      if (list.length) { setI(0); setSteps(list); }
    }, wait);
    return () => clearTimeout(t);
  }, [path, steps, finish]);

  const measure = useCallback(() => {
    if (!steps) return;
    const el = target(steps[i].id);
    setVp({ w: window.innerWidth, h: window.innerHeight });
    if (!el) { setBox(null); return; }
    const r = el.getBoundingClientRect();
    setBox({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 });
  }, [steps, i]);

  useLayoutEffect(() => {
    if (!steps) return;
    const el = target(steps[i].id);
    if (el) {
      const r = el.getBoundingClientRect();
      // Les éléments de l'en-tête et de la barre du bas sont toujours visibles ; les autres sont ramenés à l'écran.
      if (!el.closest("header, nav") && (r.top < 64 || r.bottom > window.innerHeight - 80)) el.scrollIntoView({ block: "center" });
    }
    measure();
    next.current?.focus({ preventScroll: true });
  }, [steps, i, measure]);

  useEffect(() => {
    if (!steps) return;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    window.addEventListener("resize", on); window.addEventListener("scroll", on, true); window.addEventListener("keydown", key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", on); window.removeEventListener("scroll", on, true); window.removeEventListener("keydown", key); };
  }, [steps, measure, finish]);

  if (!steps || !vp.w) return null;
  const step = steps[i];
  const last = i === steps.length - 1;

  // Bulle : sous l'élément s'il est en haut de l'écran, au-dessus sinon ; jamais hors de l'écran.
  const bw = Math.min(320, vp.w - 32);
  const cx = box ? box.x + box.w / 2 : vp.w / 2;
  const below = !box || box.y + box.h / 2 < vp.h / 2;
  const left = Math.max(16, Math.min(cx - bw / 2, vp.w - bw - 16));
  const arrow = Math.max(20, Math.min(cx - left, bw - 20));
  const pos: React.CSSProperties = box
    ? below ? { top: box.y + box.h + 14, left, width: bw } : { bottom: vp.h - box.y + 14, left, width: bw }
    : { top: "50%", left, width: bw, translate: "0 -50%" };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" className="fixed inset-0 z-[70]">
      <div className="tour-scrim" aria-hidden="true" onClick={finish}
        style={box ? { clipPath: `path(evenodd, "${holePath(box, vp.w, vp.h)}")` } : undefined} />
      {box && <div key={`r${i}`} className="tour-ring" aria-hidden="true"
        style={{ width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)`, borderRadius: Math.min(16, box.h / 2) }} />}
      <div key={`b${i}`} className="tour-bubble fixed rounded-2xl bg-white p-4 shadow-xl ring-1 ring-black/5" style={pos}>
        {box && <span aria-hidden="true" className={`absolute h-3 w-3 rotate-45 bg-white ${below ? "-top-1.5" : "-bottom-1.5"}`} style={{ left: arrow - 6 }} />}
        <p className="text-xs font-bold uppercase tracking-wide text-orange-text">Visite guidée · {i + 1}/{steps.length}</p>
        <h2 id="tour-title" className="mt-1 font-display text-lg font-bold">{step.title}</h2>
        <p id="tour-text" className="mt-1 text-sm leading-relaxed text-slate">{step.text}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto flex gap-1.5" aria-hidden="true">
            {steps.map((s, k) => <span key={s.id} className={`h-1.5 rounded-full ${k === i ? "w-4 bg-orange" : "w-1.5 bg-line"}`} />)}
          </span>
          {!last && <button type="button" onClick={finish} className="press btn btn-ghost btn-sm">Passer</button>}
          <button ref={next} type="button" onClick={() => (last ? finish() : setI(i + 1))} className="press btn btn-primary btn-sm">
            {last ? "C'est compris" : "Suivant"}
          </button>
        </div>
      </div>
    </div>
  );
}
