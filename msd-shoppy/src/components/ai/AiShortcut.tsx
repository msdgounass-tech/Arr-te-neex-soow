import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/** Accès contextuel à Shoppy AI depuis une page de l'espace vendeur (aucun appel d'IA tant que le vendeur ne le demande pas). */
export function AiShortcut({ title, text, links }: { title: string; text: string; links: { href: string; label: string }[] }) {
  return (
    <aside className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:items-center">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-white"><Icon name="sparkles" size={20} /></span>
      <span className="min-w-0 flex-1"><b className="block text-sm">{title}</b><span className="text-sm text-slate">{text}</span></span>
      <span className="flex flex-wrap gap-2">{links.map((l) => <Link key={l.href} href={l.href} className="btn btn-sm btn-secondary press">{l.label}</Link>)}</span>
    </aside>
  );
}
