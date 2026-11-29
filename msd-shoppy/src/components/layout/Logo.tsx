import Image from "next/image";
import Link from "next/link";

/** Logo officiel de l'application (public/logo-mark.png, généré depuis le logo fourni). */
export function LogoMark({ size = 32 }: { size?: number }) {
  return <Image src="/logo-mark.png" alt="" width={size} height={size} aria-hidden="true" className="shrink-0 rounded-[22%]" priority />;
}

export function Logo() {
  return (
    <Link href="/" className="press flex items-center gap-2" aria-label="Shoppy by MSD, accueil">
      <LogoMark />
      <span className="font-display text-[1.2rem] font-bold leading-none tracking-tight">
        Shoppy <span className="text-[0.8em] font-semibold text-orange-text">by MSD</span>
      </span>
    </Link>
  );
}
