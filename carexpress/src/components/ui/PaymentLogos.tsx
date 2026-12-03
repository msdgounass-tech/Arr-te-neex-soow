import { clsx } from "clsx";

/** Pastilles des moyens de paiement (marques nommées en texte, sans reproduire leurs logos officiels). */
export function PaymentLogos({ className, cashLabel }: { className?: string; cashLabel?: string }) {
  const items = [
    { label: "Wave", cls: "bg-[#1dc8f2]/12 text-[#0a7fa0]" },
    { label: "Orange Money", cls: "bg-[#ff7900]/12 text-[#c25800]" },
    { label: "Visa", cls: "bg-[#1a1f71]/8 text-[#1a1f71]" },
    { label: "Mastercard", cls: "bg-[#eb001b]/8 text-[#b3001a]" },
    ...(cashLabel ? [{ label: cashLabel, cls: "bg-ink/6 text-ink" }] : []),
  ];
  return (
    <div className={clsx("flex flex-wrap gap-1.5", className)}>
      {items.map((i) => (
        <span key={i.label} className={clsx("rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide", i.cls)}>
          {i.label}
        </span>
      ))}
    </div>
  );
}

const PROVIDER_STYLE: Record<string, { label: string; cls: string }> = {
  wave: { label: "Wave", cls: "bg-[#1dc8f2]/12 text-[#0a7fa0]" },
  orange_money: { label: "Orange Money", cls: "bg-[#ff7900]/12 text-[#c25800]" },
  card: { label: "Visa · Mastercard", cls: "bg-[#1a1f71]/8 text-[#1a1f71]" },
  cash: { label: "FCFA", cls: "bg-ink/6 text-ink" },
};

export function ProviderLogo({ provider, className }: { provider: string; className?: string }) {
  const s = PROVIDER_STYLE[provider] ?? PROVIDER_STYLE.cash;
  return <span className={clsx("rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold tracking-wide", s.cls, className)}>{s.label}</span>;
}
