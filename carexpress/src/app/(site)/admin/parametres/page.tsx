import type { Metadata } from "next";
import { currentLocale, requireAdminPage } from "@/server/session";
import { tr } from "@/i18n";
import { getSettings, listPartners, listPolicies } from "@/server/services/admin";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PartnerForm, PolicyForm, SettingForm } from "@/components/admin/SettingsForms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "admin.settings"), robots: { index: false } };
}

export default async function AdminSettingsPage() {
  await requireAdminPage("settings");
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, `adminSettings.${k}`);
  const [s, policies, partners] = await Promise.all([getSettings(), listPolicies(), listPartners()]);
  return (
    <>
      <PageTitle title={tr(locale, "admin.settings")} subtitle={t("subtitle")} />
      <div className="grid gap-6 xl:grid-cols-2">
        <SettingForm settingKey="commission" title={t("commission")} hint={t("commissionHint")} initial={s.commission || {}} fields={[
          { key: "rate", label: t("rate"), type: "percent" },
          { key: "include_delivery", label: t("includeDelivery"), type: "bool" },
          { key: "include_insurance", label: t("includeInsurance"), type: "bool" },
          { key: "include_security_deposit", label: t("includeDeposit"), type: "bool" },
        ]} />
        <SettingForm settingKey="deposit" title={t("deposit")} initial={s.deposit || {}} fields={[
          { key: "enabled", label: t("depositEnabled"), type: "bool" },
          { key: "percent", label: t("depositPercent"), type: "number" },
          { key: "min_amount", label: t("depositMin"), type: "number" },
          { key: "balance_due", label: t("balanceDue"), type: "select", options: [["at_pickup", t("balanceDueOpt.at_pickup")], ["before_pickup", t("balanceDueOpt.before_pickup")]] },
        ]} />
        <SettingForm settingKey="booking" title={t("booking")} initial={s.booking || {}} fields={[
          { key: "cash_enabled", label: t("cashEnabled"), type: "bool" },
          { key: "hold_minutes", label: t("holdMinutes"), type: "number" },
          { key: "min_lead_hours", label: t("minLead"), type: "number" },
          { key: "max_advance_days", label: t("maxAdvance"), type: "number" },
          { key: "max_pending_per_client", label: t("maxPending"), type: "number" },
          { key: "max_cash_unpaid_per_client", label: t("maxCash"), type: "number" },
          { key: "auto_complete_hours", label: t("autoComplete"), type: "number" },
        ]} />
        <SettingForm settingKey="platform" title={t("platform")} hint={t("platformHint")} initial={s.platform || {}} fields={[
          { key: "legal_name", label: t("legalName"), type: "text" }, { key: "ninea", label: t("ninea"), type: "text" },
          { key: "rccm", label: t("rccm"), type: "text" }, { key: "address", label: t("address"), type: "text" },
          { key: "support_email", label: t("supportEmail"), type: "text" }, { key: "support_phone", label: t("supportPhone"), type: "text" },
          { key: "support_whatsapp", label: t("supportWhatsapp"), type: "text" },
        ]} />
        <section className="card grid min-w-0 content-start gap-4 p-5">
          <h2 className="text-base font-bold">{t("policies")}</h2>
          {policies.map((p) => <PolicyForm key={p.slug} slug={p.slug} rules={p.rules} active={p.active} />)}
        </section>
        <section className="card grid min-w-0 content-start gap-4 p-5">
          <div><h2 className="text-base font-bold">{t("partners")}</h2><p className="mt-1 text-sm text-muted">{t("partnersHint")}</p></div>
          {partners.length === 0 && <p className="text-sm text-muted">{t("noPartners")}</p>}
          {partners.map((p) => <PartnerForm key={p.id} partner={p as never} />)}
          <PartnerForm />
        </section>
      </div>
    </>
  );
}
