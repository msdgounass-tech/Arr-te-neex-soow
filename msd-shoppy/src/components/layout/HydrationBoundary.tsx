"use client";
import type { ReactNode } from "react";

/**
 * Composant transparent placé entre <main> et le contenu des pages (erreur React #418).
 *
 * Le routeur de Next référence le module `error.tsx`, chargé à part. Quand ce fichier arrive après le début de
 * l'hydratation, React se suspend sur l'enfant direct de <main> puis « rejoue » <main> sans remettre à zéro son
 * curseur d'hydratation : il compare alors <main> à la <section> qu'il contient et signale une fausse différence.
 * Avec ce composant intermédiaire, c'est lui qui est rejoué, et React gère correctement ce cas.
 * Ne pas retirer sans avoir vérifié l'absence d'erreur #418 en production (script de test : chargement retardé
 * du fichier error-*.js).
 */
export function HydrationBoundary({ children }: { children: ReactNode }) {
  return children;
}
