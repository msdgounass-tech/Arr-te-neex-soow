"use client";
import { useEffect } from "react";
import { saveView, type RecentView } from "@/lib/search-history";

/** Mémorise le produit consulté dans l'historique local (page de recherche « Vu récemment »). */
export function RecordView(v: RecentView) {
  useEffect(() => { saveView(v); }, [v.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
