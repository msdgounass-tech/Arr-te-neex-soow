"use client";

import { useEffect } from "react";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/50 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] bg-white p-6 sm:rounded-[26px]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-surface" onClick={onClose} aria-label={t("common.close")}><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
