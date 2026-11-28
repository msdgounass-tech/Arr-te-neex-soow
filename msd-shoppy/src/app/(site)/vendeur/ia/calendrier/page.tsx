import Link from "next/link";
import { getAiAccess } from "@/lib/ai/access";
import { isCampaignTime, upcomingEvents } from "@/lib/calendar";
import { DataNote } from "@/components/ai/Locked";
import { formatDate } from "@/lib/format";

export const metadata = { title: "Calendrier commercial" };

export default async function CalendarPage() {
  const { mine, sb } = await getAiAccess();
  const { data: domain } = await sb.from("domains").select("slug").eq("id", mine.shop.domain_id).maybeSingle();
  const events = upcomingEvents(new Date(), 365);
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">Calendrier commercial</h2>
      <DataNote>Les dates de Korité, Tabaski et de la rentrée sont estimées : elles dépendent de l'observation de la lune ou des annonces officielles. Préparez vos campagnes dans la « fenêtre » indiquée.</DataNote>
      <ul className="space-y-3">{events.map((e) => {
        const mine_ = domain?.slug ? e.domains.includes(domain.slug) : true; const now = isCampaignTime(e);
        const brief = `Campagne ${e.name} : ${e.angle}. Idées : ${e.ideas.join(", ")}.`;
        return (
          <li key={e.key} className={`card space-y-2 p-4 ${now ? "border-orange-strong" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-lg">{e.name}</b>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${now ? "bg-orange-soft text-orange-text" : "bg-mist text-slate"}`}>
                {e.daysLeft === 0 ? "Aujourd'hui" : `Dans ${e.daysLeft} jour(s)`}{now ? " · c'est le moment" : ""}</span></div>
            <p className="text-sm text-slate">{e.estimated ? "Vers le " : "Le "}{formatDate(e.date + "T12:00:00Z")} · lancer la campagne {e.leadDays} jours avant{mine_ ? "" : " · peu lié à votre domaine"}</p>
            <p className="text-sm"><b>{e.angle}.</b> {e.ideas.join(" · ")}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/vendeur/ia/publicite?brief=${encodeURIComponent(brief)}`} className="btn btn-sm btn-primary press">Préparer la campagne</Link>
              <Link href={`/vendeur/ia/conseiller?q=${encodeURIComponent(`Quels produits de ma boutique mettre en avant pour ${e.name} et à quel prix ?`)}`} className="btn btn-sm btn-secondary press">Conseil de Shoppy AI</Link>
            </div>
          </li>);
      })}</ul>
    </div>
  );
}
