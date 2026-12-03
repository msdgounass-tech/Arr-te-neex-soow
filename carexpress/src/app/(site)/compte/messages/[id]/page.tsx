import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clsx } from "clsx";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { conversationMessages, conversations } from "@/server/services/social";
import { ConversationList } from "@/components/account/ConversationList";
import { MessageComposer } from "@/components/account/MessageComposer";
import { Icon } from "@/components/ui/Icon";
import { shortDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "messagesPage.title"), robots: { index: false } };
}

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUserPage();
  const locale = await currentLocale();
  const data = await conversationMessages(user.id, id).catch(() => null);
  if (!data) notFound();
  const list = await conversations(user.id);
  const { meta, messages, conversation } = data;
  return (
    <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="hidden lg:block"><ConversationList items={list} activeId={id} locale={locale} /></div>
      <section className="card flex h-[calc(100dvh-14rem)] min-h-[420px] flex-col overflow-hidden">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Link href="/compte/messages" className="grid h-9 w-9 place-items-center rounded-full hover:bg-surface lg:hidden" aria-label={tr(locale, "messagesPage.title")}><Icon name="chevronLeft" size={18} /></Link>
          <div className="min-w-0">
            <p className="truncate font-bold">{meta.other_name}</p>
            <p className="truncate text-xs text-muted">{meta.vehicle_title}{meta.reference ? ` · ${meta.reference}` : ""}</p>
          </div>
          {conversation.vehicle_id && <Link href={`/voitures/${conversation.vehicle_id}`} className="ml-auto text-sm font-semibold text-brand-700">{tr(locale, "bookingView.vehicle")}</Link>}
        </header>
        <ol className="flex flex-1 flex-col gap-2 overflow-y-auto bg-surface/50 p-4">
          <li className="mx-auto mb-2 max-w-sm rounded-xl bg-white px-3 py-2 text-center text-xs text-muted">{tr(locale, "messagesPage.safety")}</li>
          {messages.map((m) => {
            const mine = m.sender_id === user.id;
            return (
              <li key={m.id} className={clsx("max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm", mine ? "self-end rounded-br-md bg-ink text-white" : "self-start rounded-bl-md bg-white text-ink shadow-card")}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <p className={clsx("mt-1 text-[11px]", mine ? "text-white/60" : "text-subtle")}>{shortDateTime(m.created_at, locale)}{mine && m.read_at ? " · ✓✓" : ""}</p>
              </li>
            );
          })}
        </ol>
        <MessageComposer conversationId={id} />
      </section>
    </div>
  );
}
