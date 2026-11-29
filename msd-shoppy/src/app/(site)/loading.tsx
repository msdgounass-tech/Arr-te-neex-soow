/** Affiché immédiatement pendant le chargement d'une page (navigation fluide, sans écran figé). */
export default function Loading() {
  return (
    <div className="container-page py-6" role="status" aria-live="polite">
      <span className="sr-only">Chargement…</span>
      <div className="page-loader" aria-hidden="true" />
      <div className="skeleton h-12 rounded-2xl" />
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="overflow-hidden rounded-2xl border border-line/80"><div className="skeleton aspect-square" /><div className="space-y-2 p-2.5"><div className="skeleton h-3 rounded" /><div className="skeleton h-4 w-1/2 rounded" /></div></div>)}
      </div>
    </div>
  );
}
