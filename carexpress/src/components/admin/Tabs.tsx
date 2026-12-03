import Link from "next/link";

export function PillTabs({ items }: { items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <div className="mb-5 flex gap-1.5 overflow-x-auto" role="tablist">
      {items.map((i) => (
        <Link key={i.href} href={i.href} role="tab" aria-selected={i.active}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${i.active ? "bg-ink text-white" : "bg-surface text-muted hover:text-ink"}`}>
          {i.label}{i.count !== undefined && <span className="ml-1 opacity-60">{i.count}</span>}
        </Link>
      ))}
    </div>
  );
}

export function SearchBar({ q, placeholder, hidden = {}, label }: { q?: string; placeholder: string; hidden?: Record<string, string | undefined>; label: string }) {
  return (
    <form className="mb-4 flex gap-2" role="search">
      {Object.entries(hidden).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <input name="q" defaultValue={q} className="input min-w-0 flex-1" placeholder={placeholder} aria-label={label} />
      <button className="btn btn-dark">{label}</button>
    </form>
  );
}
