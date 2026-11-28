"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { toast } from "@/components/ui/toast";

const KEY = "msd-compare", MAX = 3;
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const write = (ids: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(ids)); window.dispatchEvent(new Event(KEY)); } catch { /* navigation privée */ } };

/** Ajoute le produit à la comparaison (3 au maximum), avec un lien direct dès 2 produits. */
export function CompareButton({ productId }: { productId: string }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { const sync = () => setIds(read()); sync(); window.addEventListener(KEY, sync); return () => window.removeEventListener(KEY, sync); }, []);
  const on = ids.includes(productId);
  return (
    <>
      <button type="button" aria-pressed={on} className={`btn btn-secondary press ${on ? "!border-orange-strong !text-orange-text" : ""}`}
        onClick={() => {
          if (on) { write(ids.filter((i) => i !== productId)); return; }
          if (ids.length >= MAX) { toast(`Vous comparez déjà ${MAX} produits. Retirez-en un.`, "error"); return; }
          write([...ids, productId]); toast("Ajouté à la comparaison");
        }}><Icon name="list" size={18} /> {on ? "Comparé" : "Comparer"}</button>
      {ids.length >= 2 && <Link href={`/comparer?ids=${ids.join(",")}`} className="btn btn-primary press">Voir ({ids.length})</Link>}
    </>
  );
}

export function ClearCompare() {
  return <button type="button" className="btn btn-secondary press" onClick={() => { write([]); window.location.href = "/explorer"; }}>Vider la comparaison</button>;
}
