const BODY: Record<string, string> = {
  citadine: "M14 44 L15 35 Q17 30 23 29 L38 27 Q46 17 57 16 L76 16 Q86 17 94 28 L104 31 Q110 33 110 40 L110 44 Z",
  berline: "M6 44 L8 36 Q10 31 18 30 L34 28 Q44 18 56 17 L80 17 Q90 18 98 27 L110 29 Q116 31 116 38 L116 44 Z",
  suv: "M8 44 L8 30 Q9 24 16 23 L30 22 Q36 12 46 11 L86 11 Q94 12 100 22 L108 24 Q114 26 114 34 L114 44 Z",
  "4x4": "M8 44 L8 22 Q8 15 15 15 L84 14 Q90 14 94 20 L102 26 Q112 27 112 34 L112 44 Z M14 13 L80 12",
  luxe: "M4 44 L6 37 Q8 33 16 32 L36 29 Q50 20 62 19 L80 19 Q92 21 102 29 L112 31 Q118 33 117 40 L116 44 Z",
  minibus: "M6 44 L6 16 Q6 10 12 10 L96 10 Q102 10 106 16 L114 28 Q116 31 116 36 L116 44 Z",
  utilitaire: "M6 44 L6 10 L72 10 L72 44 Z M75 44 L75 20 L98 20 Q104 20 108 26 L114 32 L114 44 Z",
};
const WHEELS: Record<string, [number, number]> = {
  citadine: [32, 90], berline: [30, 94], suv: [30, 92], "4x4": [30, 92], luxe: [28, 96], minibus: [26, 96], utilitaire: [24, 98],
};

/** Silhouette simplifiée par catégorie (illustrations de la page d'accueil). */
export function CategoryGlyph({ category, className }: { category: string; className?: string }) {
  const [a, b] = WHEELS[category] ?? WHEELS.berline;
  return (
    <svg viewBox="0 0 122 56" className={className} aria-hidden="true">
      <path d={BODY[category] ?? BODY.berline} fill="currentColor" />
      {[a, b].map((x) => (
        <g key={x}>
          <circle cx={x} cy="45" r="9" fill="currentColor" stroke="#fff" strokeWidth="3" />
          <circle cx={x} cy="45" r="3" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}
