"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { becomeOwnerAction } from "@/app/(site)/proprietaire/actions";

const TYPES = ["individual", "agency", "company"] as const;

export function ActivateOwnerForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [type, setType] = useState<(typeof TYPES)[number]>("individual");
  const [company, setCompany] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="card grid gap-5 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); setErr(null); start(async () => {
      const r = await becomeOwnerAction({ ownerType: type, companyName: company });
      if (!r.ok) return setErr(r.message);
      router.push("/proprietaire"); router.refresh();
    }); }}>
      <fieldset>
        <legend className="field-label">{t("activatePage.type")}</legend>
        <div className="mt-1 grid gap-3 sm:grid-cols-3" role="radiogroup">
          {TYPES.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)}
              className={clsx("rounded-2xl border-2 p-4 text-left transition", type === k ? "border-brand bg-brand-50/60" : "border-line hover:border-ink/25")}>
              <span className="block font-bold">{t(`enums.ownerType.${k}`)}</span>
              <span className="mt-1 block text-sm text-muted">{t(`activatePage.typeHint.${k}`)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {type !== "individual" && (
        <label><span className="field-label">{t("activatePage.companyName")}</span>
          <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} required maxLength={120} autoComplete="organization" /></label>
      )}
      {err && <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-semibold text-danger">{err}</p>}
      <button className="btn btn-primary btn-lg justify-self-start" disabled={pending}>{pending ? t("common.loading") : t("activatePage.submit")}</button>
    </form>
  );
}
