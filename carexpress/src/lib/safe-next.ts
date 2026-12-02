/** N'accepte que des chemins internes (évite les redirections ouvertes vers un site tiers). */
export function safeNext(v: unknown, fallback = "/") {
  if (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return fallback;
  return v.slice(0, 500);
}
