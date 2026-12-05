/**
 * Client Supabase du navigateur chargé à la demande : la bibliothèque (~56 Ko) n'est plus téléchargée au
 * premier affichage des pages qui ne s'en servent qu'après coup (favoris, statistiques de visite, « Pour vous »).
 */
export async function supabaseLazy() {
  const { supabaseBrowser } = await import("./client");
  return supabaseBrowser();
}
