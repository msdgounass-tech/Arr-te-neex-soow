import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { db } from "@/server/db";
import { listCities } from "@/server/services/vehicles";
import { PageTitle } from "@/components/layout/DashboardNav";
import { PasswordForm, ProfileForm } from "@/components/account/ProfileForms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "profilePage.title") };
}

export default async function ProfilePage() {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const [[extra], cities] = await Promise.all([
    db()`select bio, exists (select 1 from cx.documents d where d.user_id = u.id and d.type in ('id_card', 'passport') and d.status = 'approved') as idok
      from cx.users u where u.id = ${user.id}`,
    listCities(),
  ]);
  return (
    <>
      <PageTitle title={tr(locale, "profilePage.title")} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <ProfileForm
          initial={{ fullName: user.fullName, email: user.email, phone: user.phone, cityId: user.cityId, birthDate: user.birthDate, locale: user.locale, bio: extra?.bio ?? null, companyName: user.companyName }}
          cities={cities.map((c) => ({ id: c.id, name: c.name }))}
          showCompany={user.isOwner && user.ownerType !== "individual"}
          birthLocked={!!extra?.idok && !!user.birthDate}
        />
        <PasswordForm />
      </div>
    </>
  );
}
