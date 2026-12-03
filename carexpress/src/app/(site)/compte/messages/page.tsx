import type { Metadata } from "next";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { conversations } from "@/server/services/social";
import { PageTitle } from "@/components/layout/DashboardNav";
import { EmptyState } from "@/components/ui/Section";
import { ConversationList } from "@/components/account/ConversationList";

export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "messagesPage.title") };
}

export default async function MessagesPage() {
  const user = await requireUserPage();
  const locale = await currentLocale();
  const list = await conversations(user.id);
  return (
    <>
      <PageTitle title={tr(locale, "messagesPage.title")} subtitle={tr(locale, "messagesPage.safety")} />
      {list.length ? <ConversationList items={list} locale={locale} /> : <EmptyState icon="chat" title={tr(locale, "messagesPage.empty")} />}
    </>
  );
}
