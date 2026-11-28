import { AiNav } from "@/components/ai/AiNav";
import { Icon } from "@/components/ui/Icon";

export const metadata = { title: { default: "Shoppy AI", template: "%s · Shoppy AI" } };

export default function AiLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <header className="ai-surface flex items-center gap-4 p-4 md:p-5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,var(--color-orange-strong),#f59e0b)] text-white shadow-[0_8px_20px_-8px_rgb(201_72_11/0.7)]"><Icon name="sparkles" size={24} /></span>
        <div className="min-w-0"><h1 className="section-title text-2xl md:text-3xl">Shoppy AI</h1>
          <p className="text-sm text-slate">Votre assistant commercial, branché sur les données réelles de votre boutique. Vous validez toujours avant publication.</p></div>
      </header>
      <AiNav />
      {children}
    </div>
  );
}
