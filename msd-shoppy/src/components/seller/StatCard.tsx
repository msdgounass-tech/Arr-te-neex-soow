import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { CountUp } from "@/components/motion/CountUp";

/** Carte de chiffre. Les valeurs numériques défilent une fois (CountUp, 0,6 s, désactivé si « réduire les animations »). */
export function StatCard({ label, value, icon, href, hint, tone = "neutral", money = false }:
  { label: string; money?: boolean; value: string | number | React.ReactNode; icon: string; href?: string; hint?: string; tone?: "neutral" | "orange" | "success" }) {
  const chip = tone === "orange" ? "bg-orange-soft text-orange-text" : tone === "success" ? "bg-success-soft text-success" : "bg-mist text-ink";
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium leading-snug text-slate">{label}</span>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${chip}`}><Icon name={icon} size={18} /></span>
      </span>
      <span className="mt-2 block font-display text-[1.7rem] font-bold leading-none tracking-tight text-ink">{typeof value === "number" ? <CountUp value={value} kind={money ? "money" : "number"} /> : value}</span>
      {hint && <span className="mt-2 block text-xs leading-snug text-slate">{hint}</span>}
    </>
  );
  return href ? <Link href={href} className="card press block p-4 hover:border-[#c9d0cc]">{body}</Link> : <div className="card p-4">{body}</div>;
}
