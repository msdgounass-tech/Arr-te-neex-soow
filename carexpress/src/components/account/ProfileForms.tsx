"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { PasswordInput } from "@/components/auth/Forms";
import { changePasswordAction, logoutOthersAction, updateProfileAction } from "@/app/(site)/compte/actions";
import { LOCALES, LOCALE_LABELS } from "@/i18n/locales";

type Msg = { ok: boolean; text: string } | null;
const Note = ({ m }: { m: Msg }) => m ? <p role={m.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${m.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}`}>{m.text}</p> : null;

export function ProfileForm({ initial, cities, showCompany, birthLocked }: {
  initial: { fullName: string; email: string; phone: string; cityId: number | null; birthDate: string | null; locale: string; bio: string | null; companyName: string | null };
  cities: { id: number; name: string }[]; showCompany: boolean; birthLocked: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [f, setF] = useState({ ...initial, cityId: initial.cityId ? String(initial.cityId) : "", birthDate: initial.birthDate || "", bio: initial.bio || "", companyName: initial.companyName || "" });
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await updateProfileAction({ fullName: f.fullName, locale: f.locale, cityId: f.cityId, birthDate: f.birthDate, bio: f.bio, companyName: f.companyName });
      setMsg(r.ok ? { ok: true, text: t("profilePage.saved") } : { ok: false, text: r.fields ? Object.values(r.fields)[0] : r.message });
      if (r.ok) router.refresh();
    }); }}>
      <label className="sm:col-span-2"><span className="field-label">{t("profilePage.fullName")}</span><input className="input" value={f.fullName} onChange={set("fullName")} required autoComplete="name" /></label>
      <label><span className="field-label">{t("profilePage.email")}</span><input className="input bg-surface" value={f.email} readOnly /></label>
      <label><span className="field-label">{t("profilePage.phone")}</span><input className="input bg-surface" value={f.phone} readOnly /></label>
      <p className="-mt-2 text-xs text-muted sm:col-span-2">{t("profilePage.contactLocked")}</p>
      <label><span className="field-label">{t("profilePage.city")}</span>
        <select className="input" value={f.cityId} onChange={set("cityId")}><option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label><span className="field-label">{t("profilePage.birthDate")}</span><input type="date" className="input" value={f.birthDate} onChange={set("birthDate")} readOnly={birthLocked} />
        <span className="mt-1 block text-xs text-muted">{t("profilePage.birthHint")}</span></label>
      <label><span className="field-label">{t("profilePage.language")}</span>
        <select className="input" value={f.locale} onChange={set("locale")}>{LOCALES.map((l) => <option key={l} value={l}>{LOCALE_LABELS[l]}</option>)}</select></label>
      {showCompany && <label><span className="field-label">{t("profilePage.companyName")}</span><input className="input" value={f.companyName} onChange={set("companyName")} /></label>}
      <label className="sm:col-span-2"><span className="field-label">{t("profilePage.bio")}</span><textarea className="input min-h-20" maxLength={1000} value={f.bio} onChange={set("bio")} /></label>
      <div className="sm:col-span-2"><Note m={msg} /></div>
      <button className="btn btn-dark justify-self-start" disabled={pending}>{t("profilePage.save")}</button>
    </form>
  );
}

export function PasswordForm() {
  const { t } = useI18n();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card grid gap-4 p-5">
      <h2 className="text-base font-bold">{t("profilePage.passwordTitle")}</h2>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await changePasswordAction(cur, next);
        setMsg(r.ok ? { ok: true, text: t("profilePage.passwordChanged") } : { ok: false, text: r.fields ? Object.values(r.fields)[0] : r.message });
        if (r.ok) { setCur(""); setNext(""); }
      }); }}>
        <div><label htmlFor="current-password" className="field-label">{t("profilePage.currentPassword")}</label><PasswordInput name="current-password" value={cur} onChange={setCur} autoComplete="current-password" /></div>
        <div><label htmlFor="new-password" className="field-label">{t("profilePage.newPassword")}</label><PasswordInput name="new-password" value={next} onChange={setNext} autoComplete="new-password" />
          <p className="mt-1.5 text-xs text-muted">{t("auth.passwordHint")}</p></div>
        <Note m={msg} />
        <button className="btn btn-dark justify-self-start" disabled={pending}>{t("profilePage.changePassword")}</button>
      </form>
      <button className="justify-self-start text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => start(async () => {
        const r = await logoutOthersAction(); if (r.ok) setMsg({ ok: true, text: t("profilePage.loggedOutAll") });
      })}>{t("profilePage.logoutAll")}</button>
    </div>
  );
}
