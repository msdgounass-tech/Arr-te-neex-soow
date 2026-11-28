// Résumé des avis vérifiés (sans IA) : note, répartition, sujets qui reviennent, positifs et négatifs.
const THEMES: { key: string; label: string; re: RegExp }[] = [
  { key: "livraison", label: "Livraison", re: /livr|deliv|rapide|delai|délai|retard|arriv/i },
  { key: "qualite", label: "Qualité", re: /qualit|solide|tissu|finition|resist|résist|abîm|abim|cass/i },
  { key: "conforme", label: "Conforme à la photo", re: /conform|comme sur|photo|identique|pareil|differen|différen/i },
  { key: "prix", label: "Prix", re: /prix|cher|abordable|rapport qualit/i },
  { key: "service", label: "Accueil et service", re: /accueil|gentil|aimable|serieux|sérieux|reactif|réactif|repond|répond|service|honn/i },
  { key: "taille", label: "Taille", re: /taille|grand|petit|serr|ample/i },
];
export interface ReviewLike { rating: number; comment: string }
export function summarizeReviews(rs: ReviewLike[]) {
  const n = rs.length;
  const avg = n ? Math.round((rs.reduce((s, r) => s + r.rating, 0) / n) * 10) / 10 : null;
  const dist = [5, 4, 3, 2, 1].map((star) => ({ star, count: rs.filter((r) => r.rating === star).length }));
  const themes = THEMES.map((t) => {
    const hits = rs.filter((r) => t.re.test(r.comment));
    return { label: t.label, count: hits.length, positive: hits.filter((r) => r.rating >= 4).length, negative: hits.filter((r) => r.rating <= 2).length };
  }).filter((t) => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 4);
  return { n, avg, dist, themes };
}
