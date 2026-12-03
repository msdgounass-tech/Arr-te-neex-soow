"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { clsx } from "clsx";
import { LOCALES, LOCALE_LABELS } from "@/i18n/locales";
import { useI18n } from "@/i18n/client";
import { setLocaleAction } from "@/app/actions";
import { Icon } from "@/components/ui/Icon";

export function LanguageSwitcher({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className={clsx("inline-flex items-center gap-1 rounded-full border border-line bg-white p-1", pending && "opacity-60", className)} role="group" aria-label={t("nav.language")}>
      {!compact && <Icon name="globe" size={16} className="ml-1.5 text-muted" />}
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          title={LOCALE_LABELS[l]}
          aria-pressed={l === locale}
          onClick={() => start(async () => { await setLocaleAction(l); router.refresh(); })}
          className={clsx(
            "rounded-full px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide transition",
            l === locale ? "bg-ink text-white" : "text-muted hover:text-ink",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
