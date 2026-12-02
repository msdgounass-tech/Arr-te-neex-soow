import Link from "next/link";
import { clsx } from "clsx";

export function LogoMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#FF5A1F" />
      <path d="M26.5 13.2a9 9 0 1 0 0 13.6" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M22.5 20h11M29.5 15.8 33.7 20l-4.2 4.2" fill="none" stroke="#0C0C0E" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, href = "/", inverted = false }: { className?: string; href?: string; inverted?: boolean }) {
  return (
    <Link href={href} className={clsx("inline-flex items-center gap-2.5 shrink-0", className)} aria-label="CarExpress">
      <LogoMark />
      <span className={clsx("font-display text-[1.28rem] font-bold tracking-tight leading-none", inverted ? "text-white" : "text-ink")}>
        Car<span className="text-brand">Express</span>
      </span>
    </Link>
  );
}

/** Silhouette de voiture vectorielle (illustration de marque et repli lorsqu'une photo manque). */
export function CarSilhouette({ className, accent = "#FF5A1F", body = "#0C0C0E", glass = "#E9EAEE" }: { className?: string; accent?: string; body?: string; glass?: string }) {
  return (
    <svg viewBox="0 0 640 240" className={className} aria-hidden="true">
      <ellipse cx="332" cy="214" rx="290" ry="14" fill="#0C0C0E" opacity="0.08" />
      <path
        d="M48 172 L40 146 Q38 128 58 122 L176 108 Q214 70 262 62 L392 60 Q430 62 470 100 L560 112 Q600 118 604 146 L606 168 Q606 174 600 174 L540 174 A54 54 0 0 0 432 174 L232 174 A54 54 0 0 0 124 174 L56 174 Q48 174 48 172 Z"
        fill={body}
      />
      <path d="M200 110 Q228 82 264 76 L318 74 L318 110 Z" fill={glass} />
      <path d="M332 74 L390 74 Q418 76 448 106 L332 110 Z" fill={glass} />
      <path d="M66 140 L596 134" stroke={accent} strokeWidth="5" strokeLinecap="round" />
      <path d="M560 124 L596 128" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.9" />
      <path d="M44 132 L72 130" stroke={accent} strokeWidth="6" strokeLinecap="round" />
      {[178, 486].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="176" r="44" fill="#1d1d21" />
          <circle cx={cx} cy="176" r="27" fill="#d9dade" />
          <circle cx={cx} cy="176" r="9" fill="#1d1d21" />
          {[0, 72, 144, 216, 288].map((a) => (
            <path key={a} d={`M${cx} 176 L${cx} 152`} stroke="#1d1d21" strokeWidth="5" strokeLinecap="round" transform={`rotate(${a} ${cx} 176)`} />
          ))}
        </g>
      ))}
    </svg>
  );
}
