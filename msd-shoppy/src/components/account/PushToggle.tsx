"use client";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";
import { removePushAction, savePushAction } from "@/app/actions/push";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function keyBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Cloche : active les notifications du téléphone (rappels, promotions, fêtes) sur CET appareil. */
export function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !KEY) { setState(ios && !standalone ? "ios-install" : "unsupported"); return; }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const s = await reg?.pushManager.getSubscription();
      setState(s ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) }));
      const j = s.toJSON();
      const r = await savePushAction({ endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth });
      toast(r.ok ? r.message || "Activé" : r.error, r.ok ? "success" : "error");
      if (r.ok) setState("on");
    } catch { toast("Impossible d'activer les notifications sur cet appareil.", "error"); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    setBusy(true);
    try {
      const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (s) { await removePushAction(s.endpoint); await s.unsubscribe(); }
      setState("off"); toast("Notifications désactivées sur cet appareil.", "success");
    } finally { setBusy(false); }
  };

  if (state === "loading") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-soft p-4 text-sm">
      <span className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-orange-text"><Icon name="bell" size={18} /></span>
        <span><b className="block">Notifications sur ce téléphone</b>
          <span className="text-slate">{state === "on" ? "Activées : vous recevez les rappels, promotions et messages de Shoppy by MSD."
            : state === "denied" ? "Bloquées par votre navigateur : autorisez-les dans les réglages du site."
            : state === "ios-install" ? "Sur iPhone : touchez Partager puis « Sur l'écran d'accueil », ouvrez l'application, puis activez ici."
            : state === "unsupported" ? "Ce navigateur ne prend pas en charge les notifications."
            : "Recevez les rappels, promotions et bons plans directement sur votre téléphone."}</span></span>
      </span>
      {state === "off" && <button type="button" onClick={enable} disabled={busy} className="btn btn-primary press !min-h-10 text-sm">{busy ? "…" : "Activer"}</button>}
      {state === "on" && <button type="button" onClick={disable} disabled={busy} className="btn btn-secondary press !min-h-10 text-sm">{busy ? "…" : "Désactiver"}</button>}
    </div>
  );
}
