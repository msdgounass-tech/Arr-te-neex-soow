"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { Icon } from "@/components/ui/Icon";

export type NavItem = { href: string; label: string; icon: string; badge?: number; exact?: boolean };

/** Navigation d'espace (client, propriétaire, admin) : colonne sur ordinateur, onglets défilants sur mobile. */
export function DashboardNav({ items, title }: { items: NavItem[]; title: string }) {
  const path = usePathname();
  const isActive = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  return (
    <nav aria-label={title} className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:overflow-visible lg:px-0">
      <p className="mb-3 hidden px-3 text-xs font-bold uppercase tracking-wider text-subtle lg:block">{title}</p>
      <ul className="flex gap-1.5 lg:flex-col lg:gap-0.5">
        {items.map((i) => {
          const on = isActive(i);
          return (
            <li key={i.href} className="shrink-0">
              <Link href={i.href} aria-current={on ? "page" : undefined}
                className={clsx("flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                  on ? "bg-ink text-white" : "bg-surface text-ink hover:bg-line/60 lg:bg-transparent")}>
                <Icon name={i.icon} size={18} className={on ? "text-brand" : "text-muted"} />
                <span className="lg:flex-1">{i.label}</span>
                {!!i.badge && <span className={clsx("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold", on ? "bg-brand text-white" : "bg-brand text-white")}>{i.badge > 99 ? "99+" : i.badge}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function DashboardShell({ nav, children }: { nav: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="container-cx grid gap-6 py-6 md:py-8 lg:grid-cols-[230px_1fr] lg:gap-10">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">{nav}</aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.6rem] font-extrabold leading-tight sm:text-[2rem]">{title}</h1>
        {subtitle && <div className="mt-1 text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
