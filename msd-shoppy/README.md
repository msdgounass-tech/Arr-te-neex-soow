# Shoppy by MSD

Marketplace multi-vendeurs pour le Sénégal : chaque vendeur ouvre sa boutique, publie ses produits et reçoit des commandes ;
les acheteurs parcourent le catalogue sans compte, commandent directement et suivent leurs commandes.

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Site | Next.js 15.5 (App Router), React 19, TypeScript, Tailwind 4 | Même pile que les autres projets du dépôt, rendu serveur pour le SEO |
| Données, comptes, images | Supabase (PostgreSQL + RLS, Auth, Storage) | Isolation des vendeurs dans la base, offre gratuite pour démarrer |
| Animations | Motion 14.12 (chargé à la demande) + CSS | Une seule bibliothèque, voir `../docs/marketplace/ANIMATIONS.md` |
| Validation | Zod (serveur) + contrôles en base | Rien de sensible n'est décidé par le navigateur |
| Polices | Bricolage Grotesque + Onest, auto-hébergées | Aucun appel externe au chargement |

Dépendances de production : 8 paquets (`next`, `react`, `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `motion`, `zod`, `server-only`) + 2 polices.

## Fonctionnalités

**Acheteurs** — accueil (recherche, catégories, nouveautés, populaires, recommandés, boutiques), Explorer (recherche produits et boutiques, filtres domaine, catégorie, prix, région, disponibilité, tri), fiches produit (galerie, variantes, stock, WhatsApp prérempli avec titre et référence, appel, partage, favori, confiance simplifiée, livraison, données structurées), pages boutique (profil de confiance complet, avis vérifiés, livraison, catalogue, suivi de la boutique), favoris (appareil puis compte), panier multi-boutiques revérifié en base, commande (une par boutique, zone de livraison par boutique, paiement direct au vendeur), suivi avec frise, annulation, confirmation de réception, avis, compte (profil, commandes, adresses, notifications, paramètres, sécurité, suppression du compte), centre d'aide.

**Vendeurs** — parcours « Vendre » intelligent, création de boutique en 3 étapes avec essai de 7 jours, tableau de bord (chiffres réels uniquement), produits (photos compressées, réordonnables, variantes taille/couleur/modèle avec prix et stock, référence, disponibilité, brouillon/publication/masquage/suppression, score de qualité en direct), commandes (confirmer, refuser avec motif, préparer, expédier, livrer, terminer, historique, contact du client), boutique (identité, couverture, spécialités, coordonnées publiques, politique de retour, fermeture temporaire), livraison (zones, modes, frais, délais), statistiques 7/30/90 jours, confiance et qualité, promotion (partage, « Promouvoir sur Facebook »), assistant (8 étapes, guides, démonstrations, ignorer/reprendre), abonnement (statut, déclaration de paiement, historique).

## Outils des formules (migration 35)

| Outil | Starter | Pro | Business | Où |
|---|---|---|---|---|
| Ventes flash (produits simultanés) | 3 | 10 | 30 | `/vendeur/ventes-flash`, page publique `/ventes-flash` (barre du bas « Flash ») |
| Mise en avant « À la une » (simultanés) | — | 3 | 10 | `/vendeur/croissance`, rail de l'accueil |
| Relance des clients intéressés (par mois) | — | 8 | 30 | `/vendeur/croissance` |
| Employés | — | — | 5 | `/vendeur/equipe`, invitations dans `/compte/equipe` |
| Campagnes sponsorisées (simultanées) | — | — | 3 | `/vendeur/campagnes`, rail « Sponsorisé » de l'accueil |

Plafonds lus dans `plan_features` (modifiables par l'administration) ; toutes les règles sont appliquées en base
(remise 5–70 %, durée 1 h–7 j, prix bloqué pendant la vente, pas de vente flash après une hausse de prix de moins de 7 jours,
48 h entre deux ventes flash d'un produit, relance uniquement aux clients ayant mis le produit en favori et accepté les offres,
employés limités aux pages hors abonnement/paiement/vérification). Tests : section « migration 35 » de `supabase/tests/business.test.sql`.

## Sécurité — ce que garantit la base

- RLS sur toutes les tables. Un vendeur ne voit que ses produits, commandes et statistiques ; un client que ses commandes, adresses et favoris.
- Prix, stock et frais de livraison relus par `place_orders` ; le prix envoyé par le navigateur est ignoré. Un vendeur ne peut pas commander chez lui.
- Transitions de commande contrôlées par `set_order_status` (pas d'étape sautée, motif obligatoire pour un refus, remise en stock automatique).
- Avis uniquement pour une commande terminée, un par commande. Confiance, badges et score qualité calculés en base, jamais modifiables par le vendeur.
- Abonnement : aucune écriture directe ; activation uniquement par `admin_review_subscription_payment` (administrateur de la plateforme). Expiration = boutique masquée, données conservées.
- Images : envoyées par le serveur après vérification du propriétaire, du format et des dimensions réelles (lecture des en-têtes).

Ces règles sont couvertes par **58 tests** (`scripts/test-db.sh`).

## Installation

```bash
cd msd-shoppy
npm install
cp .env.example .env.local    # renseigner les clés Supabase
npm run dev                   # http://localhost:3000
```

### Base de données Supabase (projet dédié)

1. Créez un projet Supabase dédié à Shoppy by MSD (région `eu-west`). Ne réutilisez pas un projet existant : les noms de tables et les comptes seraient partagés.
2. Appliquez les migrations dans l'ordre : `supabase/migrations/*.sql`, puis `supabase/seed.sql` (pays, 14 régions, 8 domaines, 43 catégories). Avec la CLI : `npx supabase link --project-ref <ref>` puis `npx supabase db push` et l'exécution de `seed.sql`.
3. **Authentication > URL Configuration** : Site URL = votre domaine ; Redirect URLs = `https://votre-domaine/auth/callback`, `http://localhost:3000/auth/callback`.
4. Laissez la confirmation d'e-mail activée et configurez un SMTP (Resend, Brevo…) pour les e-mails d'inscription.
5. Le bucket `media` (public, 5 Mo, WebP/JPEG/PNG) est créé par la migration `20261126000004_storage.sql`.
6. Administrateur de la plateforme : `update public.profiles set is_platform_admin = true where id = (select id from auth.users where email = '…');`

### Tests

```bash
npm test                                  # tests unitaires (format, qualité, assistant, images, jetons d'animation)
PGPORT=54322 scripts/test-db.sh           # migrations + 200 tests métier et sécurité sur un PostgreSQL local vierge
npm run typecheck && npm run build
```

`supabase/tests/supabase_shim.sql` reproduit les rôles et `auth.uid()` de Supabase pour tester sur un PostgreSQL ordinaire. Ne jamais l'exécuter sur un vrai projet.

## Activer un abonnement (en attendant l'écran d'administration)

Le vendeur déclare sa référence Wave ou Orange Money dans **Espace vendeur > Abonnement**. Un administrateur vérifie le paiement, puis exécute (connecté avec un compte `is_platform_admin`) :

```sql
select public.admin_review_subscription_payment('<id du paiement>', true, 30);   -- false pour refuser
select public.admin_set_shop_verified('<id de la boutique>', true);              -- badge « Boutique vérifiée »
```

Les formules (`subscription_plans`) sont vides : aucun tarif n'est fixé tant qu'il n'est pas validé.

## Déploiement (non effectué)

Vercel : importer le dépôt avec **Root Directory = `msd-shoppy`**, ajouter les variables de `.env.example`. L'offre Hobby de Vercel interdit l'usage commercial : passer à Pro avant l'ouverture publique.

## Vitrine de démonstration et assistant d'administration (migration 36)

**Vitrine de démonstration** — `refresh_demo_showcase()` (tâche planifiée `shoppy-vitrine-demo`, toutes les heures) ne touche que les boutiques `is_demo` et les comptes `@demo.msdshoppy.sn` :
ventes flash, produits « À la une », campagnes sponsorisées de Moussa Tech (formule Business de démonstration, sans paiement enregistré) et 8 petites annonces de démonstration.
Les annonces de démonstration portent `classifieds.is_demo` (badge « Démo », classées après les vraies) ; `classified_contact` refuse de révéler leur numéro (`ANNONCE_DEMO`).

**Assistant Shoppy AI** (`/admin/assistant`) — l'administrateur discute avec l'IA, qui consulte toute l'administration et prépare les actions :
- `src/lib/admin-agent/tools.ts` : outils de lecture (vue d'ensemble, boutiques, paiements, annonces à vérifier, petites annonces, identités, commandes, réclamations, signalements, utilisateurs, produits, Shoppy AI, formules, bannières) et outils d'action (paiements, abonnements, badge, identités, produits, annonces, petites annonces, réclamations, signalements, modules IA, droits des formules, bannières) ;
- `src/lib/admin-agent/run.ts` : boucle d'outils (modèle `SHOPPY_ADMIN_AI_MODEL`, par défaut `claude-opus-5-5`) ;
- les lectures s'exécutent avec la session de l'administrateur (RLS + `admin_guard`) ; e-mails masqués, téléphones jamais transmis au modèle ;
- **aucune action n'est exécutée sans confirmation** : l'IA l'enregistre `proposed` dans `admin_agent_actions`, l'administrateur la confirme (ou « Tout confirmer ») ; l'exécution passe par les mêmes fonctions `admin_*` que les pages ;
- conversations, jetons et coût estimé dans `admin_agent_conversations` (chaque administrateur ne voit que les siennes).

## Plafonds mensuels (migration 37)
- **Petites annonces** : 5 publications gratuites par mois civil (heure de Dakar) et par compte (`create_classified`, `create_classified_v2` → `ANNONCES_LIMITE_MOIS`) ; toujours 10 en ligne au plus. `my_classifieds_left()` pour l'affichage.
- **Ventes flash** : 5 lancements par mois et par boutique, quelle que soit la formule (`flash_sale_launches`, `shop_flash_left()`, `QUOTA_VENTES_FLASH_MOIS`). Modifier une vente en cours ne compte pas ; un arrêt anticipé ne rend pas le lancement.
- Compte : « Profil et adresses » et « Paramètres, langue et sécurité » regroupent les anciennes pages (les anciennes adresses redirigent) ; la langue se choisit en haut de « Compte », dans les paramètres et en pied de page.

## Contrôle de l'administration et messages (migration 38)
- **Messages aux utilisateurs** (`/admin/messages`) : titre, texte (avec `{prenom}`), page ouverte, destinataires (tous, clients, vendeurs), type (promotion : seulement ceux qui acceptent ; information : tous), envoi immédiat ou programmé (heure de Dakar). Le message arrive dans la cloche (`notifications`) et, si la personne a touché « Activer » sur son téléphone, en notification du téléphone (Web Push).
  - Base : `admin_broadcasts`, `admin_create_broadcast`, `deliver_broadcast`, `run_scheduled_broadcasts` (tâche `shoppy-messages-programmes`, toutes les 5 minutes), `push_subscriptions`, `push_claim`/`push_report` (réservés au serveur : en-tête `x-shoppy-push-key`, empreinte `push_key_hash`).
  - Serveur : `src/lib/push.ts`, route `/api/push/envoi` (appelée par la base via pg_net pour les messages programmés), variables `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `PUSH_KEY`.
  - Téléphone : bouton dans Notifications et Paramètres ; sur iPhone, il faut d'abord ajouter le site à l'écran d'accueil.
- **Jours offerts** (`/admin/boutiques`) : `admin_gift_days` active N jours d'une formule, tracés dans `subscription_gifts` (aucun paiement enregistré).
- **Accueil du site** (`/admin/accueil`) : niches (`home_niches`) : nom, image (déposée dans `media/site/`), destination, ordre, visibilité.
- Petites annonces : l'administrateur n'a pas de plafond mensuel.
- Assistant Shoppy AI : outils `offrir_jours`, `envoyer_message`, `messages_envoyes`, `cadeaux_abonnement`.

## Audit de lancement (migration 39)
Voir `docs/marketplace/LANCEMENT.md` (décisions à prendre, déploiement, contrôles, retour arrière).
- `personalize` : chemin de recherche figé ; longueurs bornées des champs libres des commandes et profils (contraintes `NOT VALID`).
- Coûts IA : `admin_agent_usage` + `admin_agent_log` ; l'assistant d'administration compte dans `ai_month_spend` et s'arrête au budget (`admin_agent_budget_ok`) ; petites annonces et assistant visibles dans `admin_ai_overview`.
- Abonnements : `subscription_ref_guard` refuse une référence de transaction déjà déclarée (comparée sans espaces ni casse).

## Visite guidée

- `src/components/onboarding/WelcomeTour.tsx` : à la première visite de l'accueil (une fois par appareil), six étapes expliquent
  Rechercher, Ventes flash, Favoris, Panier, Compte et Vendre. Le reste de l'écran est assombri et flouté ; seul l'élément expliqué
  reste net, entouré d'orange. Les cibles portent l'attribut `data-tour` (en-tête sur ordinateur, barre du bas sur téléphone).
  Relancer : lien « Visite guidée » du pied de page (`/?visite=1`). Désactivée pour les outils automatiques (`navigator.webdriver`).

## Statistiques du site (migration 40)

- Administration › **Statistiques** (`/admin/statistiques`, périodes : aujourd'hui, 7, 30, 90 jours, 1 an) : visites, visiteurs différents,
  pages vues, visites par jour, origine (Google, Bing, WhatsApp, Facebook, Instagram, TikTok, accès direct…), appareils, pages les plus vues,
  recherches faites sur le site (mots, sans résultat, par photo), comptes, vendeurs, clients ayant commandé, boutiques, produits, commandes,
  messages, petites annonces, favoris, contacts WhatsApp.
- Mesure anonyme (`SiteTracker` → `log_visit`) : empreinte hachée, aucune donnée personnelle, administrateurs et robots exclus,
  une visite par session (30 minutes). Les visites ne sont comptées qu'à partir du déploiement : rien n'est reconstitué.
- Les affichages dans Google sans clic ne sont visibles que dans Google Search Console (validation du site par le propriétaire).

## Vente flash sans boutique et menu vendeur regroupé (migration 41)
- **Vente flash sans boutique** : `/petites-annonces/nouvelle?type=flash` (ou « Vente flash » dans le formulaire d'annonce). Prix normal, prix flash
  (réduction de 5 % à 90 %), durée 6 h à 3 jours (`create_flash_classified`). C'est une petite annonce : mêmes contrôles et **même plafond de
  5 publications gratuites par mois** (annonces et ventes flash ensemble). Affichée dans « Ventes flash » (section Particuliers) avec compte à rebours,
  puis retirée à la fin de la durée. Les boutiques gardent leurs ventes flash produit (5 lancements par mois).
- **Menu vendeur** : 6 menus repliables (Au quotidien, Ma boutique, Ce qui marche — Shoppy AI, Publicité et promotions, Confiance, Aide) ; aucune page
  supprimée. Téléphone : bouton « Menu » + 4 raccourcis. Tableau de bord : « Vendre plus avec Shoppy AI » (ce qui marche, produits gagnants,
  concurrents, publicité Facebook et TikTok).

## Facebook Ads (migration 42)
- **Page** : `/vendeur/facebook-ads` (tout membre de la boutique, menu « Publicité et promotions » ; aussi depuis « Partager et promouvoir »,
  bouton « Facebook Ads » sur chaque produit, qui le présélectionne).
- **Par défaut (aucune configuration Meta requise)** : le vendeur fait sa publicité **lui-même, sur son propre compte Facebook**. Il choisit sa page
  boutique ou un produit ; Shoppy prépare le lien (`?src=facebook&campagne=facebook-ads`), un texte modifiable (titre, prix réel, lien) et la photo ;
  « Ouvrir Facebook Ads » copie le lien et ouvre le Gestionnaire de publicités ; « Publier sur ma Page, puis Booster » ouvre le partage Facebook.
  Shoppy ne crée rien et ne paie rien à la place du vendeur.
- **Instagram et TikTok, même principe** : `/vendeur/instagram-ads` et `/vendeur/tiktok-ads` (composant commun `SocialPromoKit`,
  données communes `lib/promo.ts`). Texte adapté (« lien dans la bio » + mots-clés), photo enregistrée en JPEG, boutons « Ouvrir Instagram » /
  « Publicité Instagram (Gestionnaire Meta) » et « Ouvrir TikTok Ads Manager » / « Publier une vidéo sur TikTok », conseils « Booster » /
  « Promouvoir ». Liens suivis `?src=instagram` / `?src=tiktok` (statistiques). Accès aussi depuis « Partager et promouvoir » (icônes par produit).
- **Produits gagnants sur Facebook, Instagram et TikTok** (`SocialTrendWatch`, dans `/vendeur/ia/marche` et `/vendeur/facebook-ads`) : liste
  recalculée automatiquement à chaque visite depuis les données réelles de Shoppy (recherches sans offre, recherches fréquentes, produits consultés,
  catégories qui vendent). Chaque mot ouvre la Bibliothèque publicitaire Meta (publicités actives au Sénégal), TikTok, la recherche Shoppy et
  « Ajouter ce produit » (titre prérempli, `?titre=`). Limite assumée : l'API Ad Library de Meta ne fournit les publicités commerciales que pour
  l'UE et le Royaume-Uni ; la copie automatisée du site Facebook est interdite par ses conditions. Aucun chiffre Facebook n'est donc importé ni inventé.
- **Option avancée (dormante)** : si `META_APP_ID` et `META_APP_SECRET` sont un jour définis, le propriétaire peut en plus connecter son compte
  et créer des publicités en pause depuis Shoppy (jeton chiffré, `meta_owner_guard`, `appsecret_proof`, boutiques de démonstration exclues).
  Étapes : `docs/marketplace/LANCEMENT.md` § 1, ligne 11 (facultatif).
