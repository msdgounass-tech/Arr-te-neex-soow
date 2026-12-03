import { Icon } from "@/components/ui/Icon";

/** Mise en page commune des documents juridiques. */
export function LegalDocument({ title, notices, sections, meta }: { title: string; notices: string[]; sections: { title: string; body: string }[]; meta?: React.ReactNode }) {
  return (
    <div className="container-cx max-w-3xl py-12 md:py-16">
      <h1 className="text-[2rem] font-extrabold leading-tight sm:text-[2.5rem]">{title}</h1>
      {meta && <div className="mt-3 text-sm text-muted">{meta}</div>}
      {notices.map((n) => (
        <p key={n} className="mt-5 flex items-start gap-2.5 rounded-2xl bg-brand-50 p-4 text-sm font-semibold text-brand-700" role="note">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" /> {n}
        </p>
      ))}
      <div className="mt-10 grid gap-8">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-lg font-bold">{s.title}</h2>
            <p className="mt-2 leading-relaxed text-ink/85">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
