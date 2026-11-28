// Calendrier commercial du Sénégal. Les fêtes religieuses suivent le calendrier lunaire :
// leurs dates sont des estimations (± 1 à 2 jours) et sont présentées comme telles.

export interface CommercialEvent {
  key: string; name: string; date: string; estimated: boolean; leadDays: number;
  domains: string[]; angle: string; ideas: string[];
}

export const EVENTS: CommercialEvent[] = [
  { key: "noel-2026", name: "Fêtes de fin d'année", date: "2026-12-25", estimated: false, leadDays: 21, domains: ["mode", "electronique", "beaute", "maison", "alimentation", "sport"],
    angle: "Cadeaux et tenues de fête", ideas: ["Coffrets cadeaux", "Tenues de soirée", "Décoration de table", "Jouets et accessoires"] },
  { key: "nouvel-an-2027", name: "Nouvel an", date: "2026-12-31", estimated: false, leadDays: 14, domains: ["mode", "beaute", "alimentation", "electronique"],
    angle: "Préparer la soirée du 31", ideas: ["Tenues de soirée", "Boissons et gâteaux", "Maquillage", "Enceintes et lumières"] },
  { key: "saint-valentin-2027", name: "Saint-Valentin", date: "2027-02-14", estimated: false, leadDays: 14, domains: ["beaute", "mode", "alimentation"],
    angle: "Offrir à l'être aimé", ideas: ["Parfums et soins", "Bijoux et accessoires", "Coffrets duo", "Gâteaux et douceurs"] },
  { key: "korite-2027", name: "Korité", date: "2027-03-10", estimated: true, leadDays: 21, domains: ["mode", "beaute", "alimentation", "maison"],
    angle: "Belles tenues et repas de fête", ideas: ["Grands boubous et tenues brodées", "Tenues enfants", "Chaussures", "Ustensiles et vaisselle"] },
  { key: "independance-2027", name: "Fête de l'Indépendance (4 avril)", date: "2027-04-04", estimated: false, leadDays: 10, domains: ["mode", "sport", "alimentation"],
    angle: "Fierté nationale", ideas: ["Tenues aux couleurs du Sénégal", "Drapeaux et accessoires", "Maillots"] },
  { key: "tabaski-2027", name: "Tabaski", date: "2027-05-17", estimated: true, leadDays: 30, domains: ["mode", "beaute", "alimentation", "maison", "agriculture"],
    angle: "La plus grande fête de l'année", ideas: ["Tenues de fête (adultes et enfants)", "Coiffure et beauté", "Épices et condiments", "Grils, couteaux et marmites", "Moutons et aliments pour bétail"] },
  { key: "rentree-2027", name: "Rentrée scolaire", date: "2027-10-01", estimated: true, leadDays: 30, domains: ["mode", "electronique", "sport"],
    angle: "Bien équiper les enfants", ideas: ["Sacs et fournitures", "Uniformes et chaussures", "Ordinateurs et calculatrices", "Gourdes et boîtes à repas"] },
];

/** Prochains événements (dans les `withinDays` jours), du plus proche au plus lointain. */
export function upcomingEvents(now = new Date(), withinDays = 120) {
  const day = 86400000;
  return EVENTS.map((e) => ({ ...e, daysLeft: Math.ceil((new Date(e.date + "T00:00:00Z").getTime() - now.getTime()) / day) }))
    .filter((e) => e.daysLeft >= 0 && e.daysLeft <= withinDays).sort((a, b) => a.daysLeft - b.daysLeft);
}

/** C'est le moment de lancer la campagne : on est dans la fenêtre de préparation. */
export const isCampaignTime = (e: { daysLeft: number; leadDays: number }) => e.daysLeft <= e.leadDays;
