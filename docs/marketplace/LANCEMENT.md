# Shoppy by MSD — préparation au lancement

Audit du 5 décembre 2026 (branche `ccr-9ced9e68-fhugy8`). Ce document liste ce qui a été vérifié, ce qui reste à décider,
et les procédures de déploiement, de contrôle et de retour arrière.

## 1. Décisions et actions du propriétaire (bloquantes avant d'accueillir de vrais clients)

| # | Sujet | Pourquoi | Où |
|---|---|---|---|
| 1 | **Mode démonstration** | `NEXT_PUBLIC_DEMO_MODE=1` en production : bandeau « boutiques fictives » et boutiques de démonstration visibles par tous. Décider : les garder (signalées) au début, ou désactiver la variable. Les données de démo ne sont jamais supprimées automatiquement. | Vercel › Settings › Environment Variables |
| 2 | **E-mails d'authentification** | À vérifier : si aucun SMTP personnel n'est configuré, le serveur d'e-mails intégré de Supabase est limité à quelques envois par heure (inscriptions, « mot de passe oublié »). Configurer un SMTP (Brevo, Resend… offres gratuites possibles). Ce réglage n'est pas lisible depuis mes outils. | Supabase › Authentication › SMTP |
| 3 | **Adresse de support** | `NEXT_PUBLIC_SUPPORT_EMAIL` n'est pas définie : aucune adresse de contact n'est affichée. | Vercel |
| 4 | **Mentions légales** | NINEA, RCCM, adresse, directeur de la publication, récépissé CDP : non renseignés (la page affiche « à compléter »). Rien n'est inventé. | Vercel : `NEXT_PUBLIC_LEGAL_FORM`, `_NINEA`, `_RCCM`, `_ADDRESS`, `_DIRECTOR`, `_CDP` |
| 5 | **Paiement par carte** | Non connecté : nécessite un compte chez un prestataire (PayDunya, CinetPay, Stripe…). Aujourd'hui : Wave, Orange Money, « Autre », déclarés puis vérifiés par l'administration. | Décision commerciale |
| 6 | **Virement bancaire** | Non proposé : il faut le RIB à afficher. | À fournir |
| 7 | **Sauvegardes** | Offre Supabase gratuite : pas de restauration à un instant précis. Exporter régulièrement (Dashboard › Database › Backups, ou `pg_dump`), ou passer à l'offre payante. | Supabase |
| 8 | **Mots de passe compromis** | Protection « HaveIBeenPwned » désactivée (option de l'offre payante de Supabase). | Supabase › Auth › Passwords |
| 9 | **Domaine** | Le site tourne sur `shoppy-by-msd.vercel.app`. Un domaine propre (ex. `.sn`) améliore la confiance et le référencement ; mettre ensuite à jour `NEXT_PUBLIC_SITE_URL` et les URL de redirection Supabase. | Vercel › Domains |
| 10 | ~~Déploiement de l'audit~~ | **Fait le 5 décembre 2026** : migration 39 appliquée, code en ligne, contrôles du § 4 exécutés (sauf ceux qui exigent un compte administrateur). | — |
| 11 | **Facebook Ads (facultatif)** | Non nécessaire : chaque vendeur promeut lui-même sa boutique sur son compte Facebook (kit prêt). Seulement pour la création automatique depuis Shoppy : créer une application Meta (type Business) sur developers.facebook.com ; produits « Facebook Login for Business » et « Marketing API » ; URI de redirection OAuth valide : `https://shoppy-by-msd.vercel.app/api/meta/callback`. Puis Vérification d'entreprise et Examen de l'application (accès avancé) pour `ads_management`, `ads_read`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads`, `business_management`. Avant l'examen, seuls les administrateurs/testeurs de l'application peuvent se connecter. | Vercel : `META_APP_ID`, `META_APP_SECRET` (sensible) ; facultatif `META_GRAPH_VERSION` |

## 2. Ce qui a été vérifié

- **Base de données** : toutes les tables publiques ont la sécurité par ligne (RLS) ; toutes les fonctions à privilèges ont un chemin de recherche figé (dernière exception corrigée : `personalize`) ; fonctions ouvertes aux visiteurs relues une à une (lectures publiques ou protégées par la clé serveur) ; colonnes modifiables par un utilisateur limitées (impossible de se donner le rôle administrateur, de s'abonner, de se vérifier) ; stockage : envois uniquement via le serveur, dossiers par boutique, documents d'identité privés.
- **Commandes** : prix, promotions flash, coupons, frais de livraison et totaux recalculés en base ; panier multi-vendeurs testé (une commande et des frais par boutique, zone d'une autre boutique ignorée, variante exigée).
- **Tests** : 358 tests de base, 29 tests unitaires, TypeScript, compilation Next.js : tous réussis. `npm audit` (production) : 0 vulnérabilité. ESLint n'est pas installé dans le projet.
- **Pages** : 222 vérifications en production (20 pages publiques × 6 tailles d'écran, 12 pages client et 33 pages vendeur connectées sur téléphone et ordinateur) : aucune erreur JavaScript, aucun débordement horizontal, aucune image cassée, aucun message technique.
- **Lighthouse (production, mobile)** : accueil 81–92 / accessibilité 100 / bonnes pratiques 100 / SEO 100 ; fiche produit 92 / 96 / 100 / 100.
- Journaux Vercel : deux plantages de l'administration relevés (« Utilisateurs » avec les comptes invités sans e-mail ; tableau de bord, déjà corrigé auparavant) ; le premier est corrigé et déployé.
- Les pages d'administration n'ont pas pu être parcourues connectées (double authentification de l'administrateur) : vérifiées par compilation et redirection seulement.

## 3. Déploiement

1. `cd msd-shoppy && npm test && npx tsc --noEmit && PG_AS=postgres scripts/test-db.sh && npx next build`
2. Appliquer les migrations manquantes dans l'ordre (aujourd'hui : `20261209000039_audit_hardening.sql`). Elles n'effacent rien ; les contraintes ajoutées sont `NOT VALID` (aucune ligne existante n'est rejetée — vérifié : 0 ligne hors limites).
3. Déployer le code (Vercel, production).
4. Contrôles ci-dessous.

## 4. Contrôles après déploiement (10 minutes)

- [ ] Accueil, Explorer, une fiche produit, une boutique, Ventes flash, Petites annonces s'affichent (téléphone et ordinateur).
- [ ] Connexion / déconnexion ; panier ; commande sans compte jusqu'à l'écran de confirmation (sur une boutique de test).
- [ ] Espace vendeur : modifier la ville de la boutique puis recharger : la nouvelle valeur est conservée (bug corrigé).
- [ ] Administration › Accueil du site : changer l'image d'une niche (bug d'envoi corrigé).
- [ ] Administration › Shoppy AI : les lignes « Petites annonces » et « Assistant d'administration » apparaissent.
- [ ] `/robots.txt`, `/sitemap.xml` ; en-tête `X-Robots-Tag: noindex` sur `/messages`.
- [ ] Vercel › Logs : aucune erreur 500 nouvelle pendant 30 minutes.

## 5. Retour à la version précédente

- **Code** : Vercel › Deployments › version précédente › « Promote to Production » (instantané, sans perte).
- **Base** : les migrations de l'audit sont additives. Pour neutraliser sans rien supprimer :
  `alter table public.subscription_payments disable trigger subscription_ref_guard;`
  `alter table public.orders drop constraint orders_free_text_len;` (seule opération de suppression, sur une règle et non sur des données — à faire uniquement si nécessaire).
- Ne jamais réinitialiser la base de production (`db reset`).
