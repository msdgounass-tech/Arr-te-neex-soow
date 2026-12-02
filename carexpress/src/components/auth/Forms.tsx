"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { loginAction, signupAction, sendCodeAction, verifyCodeAction, requestResetAction, resetPasswordAction } from "@/app/(auth)/actions";

type Fields = Record<string, string> | undefined;

export function FieldError({ msg, id }: { msg?: string; id?: string }) {
  return msg ? <p id={id} className="mt-1.5 text-sm font-semibold text-danger">{msg}</p> : null;
}

export function Alert({ kind = "error", children }: { kind?: "error" | "success" | "info"; children: React.ReactNode }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={clsx("rounded-xl px-4 py-3 text-sm font-semibold",
      kind === "error" && "bg-danger-50 text-danger", kind === "success" && "bg-success-50 text-success", kind === "info" && "bg-surface text-ink")}>
      {children}
    </div>
  );
}

export function PasswordInput({ name, value, onChange, autoComplete, invalid, describedBy }: { name: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean; describedBy?: string }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={name} name={name} type={show ? "text" : "password"} className="input pr-12" value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete} required aria-invalid={invalid || undefined} aria-describedby={describedBy} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink"
        aria-label={show ? t("auth.hidePassword") : t("auth.showPassword")}><Icon name={show ? "eye" : "lock"} size={18} /></button>
    </div>
  );
}

// ── Connexion ──────────────────────────────────────────────────────────
export function LoginForm({ next }: { next?: string }) {
  const { t } = useI18n();
  const [identifier, setId] = useState("");
  const [password, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => { const r = await loginAction({ identifier, password, next }); if (r && !r.ok) setErr(r.message); });
    }}>
      {err && <Alert>{err}</Alert>}
      <label htmlFor="identifier"><span className="field-label">{t("auth.identifier")}</span>
        <input id="identifier" name="identifier" className="input" value={identifier} onChange={(e) => setId(e.target.value)} autoComplete="username" required inputMode="email" />
      </label>
      <div>
        <div className="flex items-center justify-between"><label htmlFor="password" className="field-label">{t("auth.password")}</label>
          <Link href="/mot-de-passe-oublie" className="mb-1.5 text-sm font-semibold text-brand-700 hover:underline">{t("auth.forgot")}</Link></div>
        <PasswordInput name="password" value={password} onChange={setPw} autoComplete="current-password" />
      </div>
      <button className="btn btn-primary btn-lg mt-2" disabled={pending}>{pending ? t("common.loading") : t("auth.submitLogin")}</button>
    </form>
  );
}

// ── Inscription ────────────────────────────────────────────────────────
export function SignupForm({ next, owner }: { next?: string; owner?: boolean }) {
  const { t } = useI18n();
  const [f, setF] = useState({ fullName: "", email: "", phone: "", password: "", companyName: "" });
  const [asOwner, setAsOwner] = useState(!!owner);
  const [ownerType, setOwnerType] = useState<"individual" | "agency" | "company">("individual");
  const [accept, setAccept] = useState(false);
  const [err, setErr] = useState<{ message: string; fields?: Fields } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const fe = err?.fields || {};

  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault(); setErr(null);
      start(async () => {
        const r = await signupAction({ ...f, asOwner, ownerType: asOwner ? ownerType : undefined, companyName: asOwner && ownerType !== "individual" ? f.companyName : undefined, acceptTerms: accept, next });
        if (r && !r.ok) setErr({ message: r.message, fields: r.fields });
      });
    }}>
      {err && <Alert>{err.message}</Alert>}
      <fieldset>
        <legend className="field-label">{t("auth.iAm")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[[false, "rent", "search"], [true, "publish", "car"]].map(([v, k, icon]) => (
            <button key={String(v)} type="button" aria-pressed={asOwner === v} onClick={() => setAsOwner(v as boolean)}
              className={clsx("flex items-start gap-2.5 rounded-2xl border-2 p-3.5 text-left text-sm font-bold transition", asOwner === v ? "border-brand bg-brand-50 text-ink" : "border-line text-muted hover:border-ink/30")}>
              <Icon name={icon as string} size={19} className={asOwner === v ? "text-brand" : ""} /> {t(`auth.${k}`)}
            </button>
          ))}
        </div>
      </fieldset>
      {asOwner && (
        <div className="grid gap-3 rounded-2xl bg-surface p-4">
          <label><span className="field-label">{t("auth.ownerType")}</span>
            <select className="input" value={ownerType} onChange={(e) => setOwnerType(e.target.value as typeof ownerType)}>
              {(["individual", "agency", "company"] as const).map((o) => <option key={o} value={o}>{t(`enums.ownerType.${o}`)}</option>)}
            </select>
          </label>
          {ownerType !== "individual" && (
            <label><span className="field-label">{t("auth.company")}</span><input className="input" value={f.companyName} onChange={set("companyName")} autoComplete="organization" aria-invalid={!!fe.companyName || undefined} /><FieldError msg={fe.companyName} /></label>
          )}
          <p className="text-xs leading-relaxed text-muted">{t("auth.ownerNote")}</p>
        </div>
      )}
      <label><span className="field-label">{t("auth.fullName")}</span><input className="input" value={f.fullName} onChange={set("fullName")} autoComplete="name" required aria-invalid={!!fe.fullName || undefined} /><FieldError msg={fe.fullName} /></label>
      <label><span className="field-label">{t("auth.email")}</span><input className="input" type="email" value={f.email} onChange={set("email")} autoComplete="email" required aria-invalid={!!fe.email || undefined} /><FieldError msg={fe.email} /></label>
      <label><span className="field-label">{t("auth.phone")}</span>
        <div className="flex"><span className="grid place-items-center rounded-l-xl border border-r-0 border-line bg-surface px-3 text-sm font-bold text-muted">+221</span>
          <input className="input !rounded-l-none" type="tel" inputMode="tel" placeholder="77 123 45 67" value={f.phone} onChange={set("phone")} autoComplete="tel-national" required aria-invalid={!!fe.phone || undefined} /></div>
        {fe.phone ? <FieldError msg={fe.phone} /> : <p className="mt-1.5 text-xs text-muted">{t("auth.phoneHint")}</p>}
      </label>
      <div><label htmlFor="new-password" className="field-label">{t("auth.password")}</label>
        <PasswordInput name="new-password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" invalid={!!fe.password} />
        {fe.password ? <FieldError msg={fe.password} /> : <p className="mt-1.5 text-xs text-muted">{t("auth.passwordHint")}</p>}
      </div>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
        <span>{t("auth.acceptTerms")} <Link href="/conditions" target="_blank" className="font-semibold text-ink underline">CGU</Link> · <Link href="/confidentialite" target="_blank" className="font-semibold text-ink underline">{t("footer.privacy")}</Link></span>
      </label>
      <button className="btn btn-primary btn-lg mt-1" disabled={pending}>{pending ? t("common.loading") : t("auth.submitSignup")}</button>
    </form>
  );
}

// ── Vérification e-mail / téléphone ────────────────────────────────────
export function VerifyChannel({ purpose, target, verified }: { purpose: "email" | "phone"; target: string; verified: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "success" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const label = purpose === "email" ? t("auth.verifyEmail") : t("auth.verifyPhone");

  return (
    <div className="rounded-2xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">{label}</p>
          <p className="truncate font-semibold text-ink">{target}</p>
        </div>
        <span className={clsx("chip", verified ? "bg-success-50 text-success" : "chip-brand")}>
          <Icon name={verified ? "checkCircle" : "clock"} size={14} /> {verified ? t("auth.verified") : t("auth.notVerified")}
        </span>
      </div>
      {!verified && (
        <div className="mt-4 grid gap-3">
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          {sent && (
            <form className="flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await verifyCodeAction(purpose, code);
                if (r.ok) { setMsg(null); router.refresh(); } else setMsg({ kind: "error", text: r.message });
              });
            }}>
              <input aria-label={t("auth.code")} placeholder={t("auth.code")} className="input text-center font-display text-lg tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              <button className="btn btn-dark shrink-0" disabled={pending || code.length !== 6}>{t("auth.verifyButton")}</button>
            </form>
          )}
          <button type="button" className={clsx("btn", sent ? "btn-outline btn-sm justify-self-start" : "btn-outline")} disabled={pending} onClick={() => start(async () => {
            const r = await sendCodeAction(purpose);
            if (!r.ok) return setMsg({ kind: "error", text: r.message });
            setSent(true);
            const d = r.data!;
            const parts = [d.sent.length ? t("auth.codeSentTo", { channels: d.sent.join(", ") }) : t("auth.codeNotSent")];
            if (d.devCode) parts.push(t("auth.devCode", { code: d.devCode }));
            setMsg({ kind: d.sent.length ? "success" : "info", text: parts.join(" ") });
          })}>
            <Icon name={purpose === "email" ? "mail" : "phone"} size={17} /> {sent ? t("auth.resendCode") : t("auth.sendCode")}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Mot de passe oublié ────────────────────────────────────────────────
export function ResetForm() {
  const { t } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [identifier, setId] = useState("");
  const [code, setCode] = useState("");
  const [password, setPw] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "success" | "info"; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (step === 3) return <div className="grid gap-4"><Alert kind="success">{t("auth.resetDone")}</Alert><Link href="/connexion" className="btn btn-primary btn-lg">{t("auth.submitLogin")}</Link></div>;
  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault(); setMsg(null);
      start(async () => {
        if (step === 1) {
          const r = await requestResetAction(identifier);
          if (!r.ok) return setMsg({ kind: "error", text: r.message });
          setStep(2);
          setMsg({ kind: "info", text: [t("auth.resetSentInfo"), r.data?.devCode ? t("auth.devCode", { code: r.data.devCode }) : ""].join(" ").trim() });
        } else {
          const r = await resetPasswordAction({ identifier, code, password });
          if (!r.ok) return setMsg({ kind: "error", text: r.fields ? Object.values(r.fields)[0] : r.message });
          setStep(3);
        }
      });
    }}>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <label><span className="field-label">{t("auth.identifier")}</span>
        <input className="input" value={identifier} onChange={(e) => setId(e.target.value)} autoComplete="username" required readOnly={step === 2} /></label>
      {step === 2 && (
        <>
          <p className="text-sm text-muted">{t("auth.resetCodeStep")}</p>
          <label><span className="field-label">{t("auth.code")}</span>
            <input className="input font-display tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required /></label>
          <div><label htmlFor="new-password" className="field-label">{t("auth.newPassword")}</label>
            <PasswordInput name="new-password" value={password} onChange={setPw} autoComplete="new-password" />
            <p className="mt-1.5 text-xs text-muted">{t("auth.passwordHint")}</p></div>
        </>
      )}
      <button className="btn btn-primary btn-lg mt-1" disabled={pending}>{pending ? t("common.loading") : step === 1 ? t("auth.resetSend") : t("auth.resetSubmit")}</button>
      <Link href="/connexion" className="text-center text-sm font-semibold text-muted hover:text-ink">{t("auth.backToLogin")}</Link>
    </form>
  );
}
