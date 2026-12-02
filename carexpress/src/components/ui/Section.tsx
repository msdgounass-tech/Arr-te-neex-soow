import Link from "next/link";
import { Icon } from "./Icon";

export function SectionHeading({ eyebrow, title, subtitle, href, linkLabel }: { eyebrow?: string; title: string; subtitle?: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h2 className="text-[1.7rem] font-bold leading-tight sm:text-[2.1rem]">{title}</h2>
        {subtitle && <p className="mt-2 text-[0.98rem] text-muted">{subtitle}</p>}
      </div>
      {href && linkLabel && (
        <Link href={href} className="group inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:text-brand-600">
          {linkLabel} <Icon name="arrowRight" size={16} className="transition group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title, text, action }: { icon?: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[22px] border border-dashed border-line bg-surface/50 px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white text-brand shadow-card"><Icon name={icon} size={26} /></span>
      <p className="mt-4 font-display text-lg font-bold text-ink">{title}</p>
      {text && <p className="mt-1.5 max-w-md text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
