# Shoppy by MSD — sécurité, données personnelles et conformité

Audit complet du 2026-11-29 (migrations 24 à 28), puis audit en 14 points du 2026-12-01 (migrations 29 à 31). Ce document décrit les protections en place, ce qui a été corrigé,
et ce qui reste à faire par le propriétaire. Toute nouvelle règle sensible vit en base et a son test dans
`msd-shoppy/supabase/tests/business.test.sql` (lancer `PG_AS=postgres scripts/test-db.sh`).

## Protections en place

| Domaine | Protection | Où |
| --- | --- | --- |
| Accès aux données | RLS sur toutes les tables, droits par colonne (profils, boutiques), fonctions `security definer` avec contrôles internes | migrations 1 à 3, 24 |
| Appels « du site » | Clé serveur `GUEST_ORDER_KEY` (en-tête `x-shoppy-guest-key`, empreinte dans `app_secrets`) exigée pour : commandes invité, réservations et clôtures IA, recherche par photo, demandes d'assistance | `guest_request_ok()`, `supabaseServerGuest()` |
| Abus | Limites persistantes par connexion (`rate_check`, empreinte HMAC de l'IP, jamais l'IP en clair), codes promo (60/h), messages (60/h), commandes invité (5 en cours par numéro), suivi de commande (5 codes faux → blocage 1 h) | migrations 17, 19, 24 |
| Coûts IA | Budget mensuel avec arrêt automatique, coût déclaré plafonné à 0,25 $ par appel, quotas par formule, IA des boutiques de démonstration plafonnée à 40 appels/jour | migrations 18, 24, 25 |
| Comptes de démonstration (mot de passe public) | Vitrine publique en lecture seule (produits, photos, boutique, avis écrits, nom), aucun dépôt de fichier, identifiants figés, coordonnées fictives sur leurs commandes, suppression impossible | migrations 24 à 26 |
| Boutiques de démonstration | Un vrai client ou un invité ne peut ni y commander ni leur écrire ; numéros de téléphone jamais affichés (ils pourraient appartenir à de vraies personnes) | migration 25, `DemoGate` |
| Contenus publics | Tendances de recherche limitées aux termes correspondant à de vrais produits publiés ; popularité calculée sur les favoris de vrais comptes | migrations 25, 27 |
| Navigateur | CSP stricte (scripts, images, connexions limités au site et à Supabase ; vidéos YouTube sans cookie et Vimeo), HSTS, COOP, `X-Frame-Options`, `nosniff`, redirections internes uniquement (`/\…` refusé) | `next.config.ts`, routes `auth/*` |
| Photos | Envoi uniquement par le serveur (vrai format, taille, nom aléatoire) : le dépôt direct dans « media » exige la clé serveur | migration 29, `storeImage` |
| Codes promo | Plafond 90 %, verrou contre les commandes simultanées, un usage par client et par boutique ; 10 commandes en attente au plus par compte | migrations 14, 29 |
| Shoppy AI (absence) | Consignes anti-détournement, réponses parlant de remise/paiement/remboursement remplacées par un message neutre, 20 réponses/jour par conversation et 100 par boutique | `actions/messages.ts`, migration 29 |
| Pièces d'identité | Envoi uniquement par le serveur, type réel vérifié (signature JPEG, PNG ou PDF), 5 Mo, espace privé | migration 30, `submitVerificationAction` |
| Compteur anti-abus | `rate_check` réservé au serveur du site (il pouvait être rempli en boucle) | migration 30 |
| Administration | Double authentification (Compte › Sécurité) : une fois activée, les droits d'administration exigent le code à chaque connexion, côté serveur et en base | migration 31, `requireAdmin` |
| Dépendances | `npm audit` : 0 vulnérabilité (zod 4.6.7, postcss 8.5.23 imposé) | `package.json` |
| Authentification | Mot de passe de 8 caractères minimum (serveur et formulaires), rotation des jetons de session, adresses de redirection limitées aux domaines du site | réglages Supabase Auth |

## Données personnelles (loi n° 2008-12)

- **Inventaire et finalités** : page publique `/aide/confidentialite` (sous-traitants : Supabase à Paris, Vercel et Anthropic aux États-Unis, Brevo en France).
- **Conservation** : purge quotidienne automatique à 03 h 17 UTC (`cron` « shoppy-purge-donnees-expirees », fonction `purge_expired_data`) :
  compteurs anti-abus 2 jours, mesure d'audience et recherches 24 mois, journaux de recherche par photo 12 mois, notifications lues 12 mois.
- **Droit d'accès et portabilité** : Compte → Paramètres → « Mes données personnelles » (`/api/mes-donnees`, fichier JSON, filtré sur l'utilisateur, même administrateur).
- **Droit à l'effacement** : `delete_my_account()` efface e-mail, téléphone et mot de passe de connexion, ferme toutes les sessions,
  supprime conversations, notifications et progressions, anonymise profil, commandes, messages de réclamation et demandes d'assistance.
  Les vendeurs demandent d'abord la fermeture de leur boutique à l'assistance.
- **Consentement** : communications promotionnelles désactivées par défaut ; acceptation des conditions enregistrée (date et version) à l'inscription
  et à l'ouverture d'une boutique ; mention d'information au moment de la commande.

## Pages juridiques

`/aide/conditions` (CGU/CGV, vendeurs, produits interdits, abonnements sans renouvellement automatique, droit sénégalais),
`/aide/confidentialite`, `/aide/mentions-legales`, `/aide/retours-reclamations`, `/aide/intelligence-artificielle`. Contenu dans `src/lib/help.ts`.

Les informations de l'éditeur ne sont **jamais inventées** : tant qu'elles manquent, la page affiche « à compléter par l'éditeur ».
Les renseigner dans Vercel (Settings → Environment Variables, puis redéployer) :

| Variable | Contenu |
| --- | --- |
| `NEXT_PUBLIC_LEGAL_EDITOR` | Nom ou raison sociale (par défaut « Shoppy by MSD ») |
| `NEXT_PUBLIC_LEGAL_FORM` | Forme juridique (entreprise individuelle, SUARL…) |
| `NEXT_PUBLIC_LEGAL_NINEA` / `NEXT_PUBLIC_LEGAL_RCCM` | Identifiants de l'entreprise |
| `NEXT_PUBLIC_LEGAL_ADDRESS` | Adresse de l'éditeur |
| `NEXT_PUBLIC_LEGAL_DIRECTOR` | Directeur ou directrice de la publication |
| `NEXT_PUBLIC_LEGAL_CDP` | Numéro du récépissé de déclaration à la CDP |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Adresse de contact publique (de préférence une adresse dédiée) |

## À faire par le propriétaire

0. **Activer la double authentification sur le compte administrateur** : Compte › Sécurité › « Activer la double authentification », scanner le QR code avec Google Authenticator. Sans elle, le mot de passe seul donne accès à toute l'administration.

1. **Déclarer les traitements à la CDP** (Commission de Protection des Données Personnelles, cdp.sn), y compris les transferts vers les
   États-Unis (Vercel, Anthropic) ; puis renseigner `NEXT_PUBLIC_LEGAL_CDP`.
2. **Renseigner l'identité de l'éditeur** (variables ci-dessus) — obligation de la loi n° 2008-08 sur les transactions électroniques.
3. **Régénérer la clé SMTP Brevo** (elle a été écrite dans une conversation) et la recoller dans Supabase › Auth › SMTP ; utiliser de préférence
   un expéditeur dédié (adresse de domaine avec SPF/DKIM) plutôt qu'une adresse personnelle.
4. **Supprimer l'ancien jeton d'accès Supabase « Msd »** et changer le mot de passe temporaire communiqué dans la conversation.
5. **Décider du sort de la démonstration** : les boutiques fictives restent visibles (étiquette « Démo », commande désactivée). À l'arrivée des
   premières vraies boutiques : `supabase/demo/remove_demo.sql` puis retirer `NEXT_PUBLIC_DEMO_MODE` sur Vercel.
6. **Confirmation des e-mails** : aujourd'hui désactivée (inscription immédiate), donc les adresses ne sont pas vérifiées. L'activer dans
   Supabase › Auth une fois l'expéditeur fiable (point 3).
7. **Option payante non activée (budget zéro)** : la vérification des mots de passe compromis (Have I Been Pwned) exige l'offre Pro de Supabase.
8. **Activer le captcha (gratuit, déjà intégré au code)** : créer un widget sur dash.cloudflare.com › Turnstile (domaines shoppy-by-msd.vercel.app
   et msd-shoppy.vercel.app). Mettre la clé **publique** dans Vercel (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, puis redéployer) **avant** d'enregistrer
   la clé **secrète** dans Supabase › Authentication › Attack Protection › Captcha (fournisseur Turnstile) — dans l'autre ordre, plus
   personne ne pourrait se connecter. Couvre connexion, inscription, mot de passe oublié, démo et commande sans compte.
9. **Espace de stockage de test vide** « zz-test-entetes » (privé, sans effet) : le supprimer dans Supabase › Storage.
