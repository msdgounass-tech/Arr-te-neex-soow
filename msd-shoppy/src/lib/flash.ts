// Ventes flash : même calcul que la base (fonction flash_unit). Le prix réellement facturé est toujours recalculé
// par la base au moment de la commande ; ce fichier sert uniquement à l'affichage.
export interface FlashFields { flash_percent?: number | null; flash_starts_at?: string | null; flash_ends_at?: string | null }

export function flashActive(p: FlashFields, now = Date.now()): boolean {
  if (p.flash_percent == null || !p.flash_starts_at || !p.flash_ends_at) return false;
  return now >= new Date(p.flash_starts_at).getTime() && now < new Date(p.flash_ends_at).getTime();
}

/** Prix après remise flash (arrondi au franc comme en base), ou le prix normal hors vente flash. */
export function flashUnit(price: number, p: FlashFields, now = Date.now()): number {
  if (!flashActive(p, now)) return price;
  return Math.max(1, Math.floor((price * (100 - (p.flash_percent as number)) + 50) / 100));
}

export const FLASH_COLUMNS = "flash_percent, flash_starts_at, flash_ends_at";
