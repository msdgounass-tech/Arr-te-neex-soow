# CarExpress

CarExpress est une marketplace de location de voitures au Sénégal, avec ou sans chauffeur.

- Les propriétaires peuvent être des particuliers, des agences de location ou des entreprises.
- La devise est le franc CFA (XOF). Le fuseau horaire est Africa/Dakar.
- Le site est en français, en anglais et en wolof.

| Couche | Technologie |
| --- | --- |
| Application | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Données | PostgreSQL : Supabase ou toute base PostgreSQL 15 ou plus. Schéma dédié `cx`, sans ORM, requêtes paramétrées avec `postgres` |
| Fichiers | Stockage privé : bucket Supabase Storage. En développement, un dossier local |
| Paiements | Wave (Checkout), Orange Money (API marchand Sonatel), Visa et Mastercard (PayDunya), espèces remises au propriétaire |
| Messages | E-mail (Resend), SMS (API SMS Orange) |
| Hébergement | Vercel. Une tâche planifiée appelle `/api/cron` |

---

## 1. État du projet

> Une fonctionnalité n'est considérée comme terminée que si elle est couverte par les tests listés au §7.

| Domaine | Ce qui est fait | Tests |
| --- | --- | --- |
| Comptes | Inscription client ou propriétaire, vérification de l'e-mail et du téléphone par code, connexion, verrouillage après 5 échecs, mot de passe oublié, révocation des sessions | Base de données + parcours e2e |
| Recherche | Filtres (ville, zone, autour de moi, catégorie, formule, budget, boîte, places, livraison, disponibilité), tri, comparaison | Base de données + e2e |
| Réservation | Devis côté serveur et conditions affichées avant paiement. Politique d'annulation figée dans la réservation. Double réservation impossible grâce à une contrainte d'exclusion PostgreSQL, y compris en parallèle | Base de données + e2e |
| Paiement en ligne | Création de la transaction chez le prestataire. Webhooks signés, puis état relu chez le prestataire. Idempotence. Montant incohérent signalé. Délai de paiement. Acompte puis solde | Base de données + webhooks (faux prestataire local) |
| Espèces | Statut distinct « espèces à régler ». Déclaration de réception par le propriétaire. Commission due enregistrée. Limite de réservations espèces non réglées par client | Base de données + e2e |
| Annulation | Remboursement calculé selon la politique figée. Annulation par le propriétaire : remboursement intégral. Annulation par CarExpress avec montant ajustable | Base de données + e2e |
| Espace client | Réservations, paiement du solde, annulation, avis, incidents, messages, favoris, notifications, documents, assistance, profil | e2e (ordinateur et mobile) |
| Espace propriétaire (sans abonnement) | Annonces, photos, documents, calendrier, envoi en validation, mise en avant, réservations, remise et retour du véhicule, revenus, avis, zones de livraison | e2e |
| Administration | Utilisateurs (suspension, droits par permission), annonces, documents, réservations, paiements et remboursements, versements manuels avec historique, litiges, avis, mises en avant, assistance, paramètres, journal d'audit | e2e |
| API mobile `/api/v1` | Authentification par jeton Bearer. Profil, villes, recherche, fiche, devis, réservations, annulation, favoris, notifications | e2e HTTP |
| Maintenance | `/api/cron` : expiration des délais de paiement, démarrage et clôture des locations, documents expirés, purge des données techniques | Base de données |
| Langues | Français (référence). Anglais complet. Wolof sur les parcours essentiels, le reste retombe sur le français | Unitaires + rendu vérifié |

**Ce qui n'est pas actif sans action de votre part** (voir §4 et §5) :

- **Paiements en ligne.** Aucun prestataire n'est configuré. Tant que les clés ne sont pas saisies, seuls les paiements en espèces sont proposés. Aucune transaction n'est jamais simulée.
- **Envoi des e-mails et des SMS.** Sans clés, les codes de vérification ne peuvent pas être envoyés en production.
- **Assurance partenaire.** Elle ne peut être activée qu'avec un contrat confirmé par l'assureur. Aucune assurance n'est présentée comme active sans contrat.
- **Photos de démonstration.** Les données de `npm run db:seed` utilisent des visuels de substitution, pas de vraies photos de véhicules.

---

## 2. Modèle économique

- **Commission seule, sans abonnement.** Le taux est de 10 % par défaut. Il se règle dans *Administration → Paramètres*, et la base de calcul aussi : livraison, assurance et caution peuvent y être incluses ou non.
- **Taux enregistré à la réservation.** Le taux et le montant de la commission sont enregistrés dans chaque réservation. Un changement de taux ne s'applique qu'aux nouvelles réservations.
- **Paiement en ligne.** CarExpress encaisse le paiement. Le montant net est versé au propriétaire après la location, manuellement, avec une référence de transaction et un historique.
- **Paiement en espèces.** Le propriétaire encaisse la totalité. La commission est due par le propriétaire. Elle se règle directement ou se compense avec ses prochains versements.
- **Caution.** Elle est remise au propriétaire à la prise du véhicule. Elle n'est jamais encaissée par CarExpress.

---

## 3. Installation locale

Prérequis : Node.js 20 ou plus, et PostgreSQL 15 ou plus avec les extensions `pgcrypto`, `citext`, `btree_gist`, `pg_trgm` et `unaccent`. Ces extensions sont disponibles sur Supabase.

```bash
cd carexpress
npm ci
cp .env.example .env.local      # renseigner au minimum DATABASE_URL, puis STORAGE_DRIVER=local et CX_DEV_EXPOSE_CODES=1
npm run db:migrate              # applique db/migrations/*.sql dans l'ordre, une seule fois chacune
npm run db:seed                 # données de démonstration (facultatif)
npm run dev                     # http://localhost:3100
```

Comptes de démonstration créés par `db:seed` (mot de passe `CX_SEED_PASSWORD`, par défaut `Demo12345!`) :

| Compte | Rôle |
| --- | --- |
| `client@carexpress.test` | client |
| `proprio@carexpress.test` | particulier |
| `agence@carexpress.test` | agence |
| `admin@carexpress.test` | super-administrateur |

**Ne jamais exécuter `db:seed` en production.**

Pour créer le premier administrateur réel :

```bash
CX_ADMIN_EMAIL=… CX_ADMIN_PHONE=77xxxxxxx CX_ADMIN_NAME="Prénom Nom" CX_ADMIN_PASSWORD=… npm run db:admin
```

---

## 4. Clés et comptes à obtenir

Les clés vont dans les variables d'environnement, jamais dans le code. Le tableau de bord d'administration affiche l'état de chaque intégration (« Configuré » ou « Non configuré »).

| Service | Variables | Où l'obtenir | Sans ces clés |
| --- | --- | --- | --- |
| Base PostgreSQL | `DATABASE_URL` | Projet Supabase (*Database → Connection string*) | L'application ne démarre pas |
| Stockage privé | `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | Supabase Storage. Créer un bucket **privé** | Envoi de photos et de documents refusé en production |
| Wave | `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` | Compte Wave Business, accès API Checkout | Wave n'est pas proposé |
| Orange Money | `ORANGE_MONEY_CLIENT_ID`, `ORANGE_MONEY_CLIENT_SECRET`, `ORANGE_MONEY_MERCHANT_CODE`, `ORANGE_MONEY_WEBHOOK_TOKEN` | Contrat marchand Orange Money / Sonatel (API eWallet) | Orange Money n'est pas proposé |
| Cartes Visa / Mastercard | `PAYDUNYA_MASTER_KEY`, `PAYDUNYA_PRIVATE_KEY`, `PAYDUNYA_TOKEN`, `PAYDUNYA_MODE` | Compte marchand PayDunya, canal carte activé | Carte non proposée |
| E-mails | `RESEND_API_KEY`, `EMAIL_FROM` | Resend. Vérifier le domaine d'envoi (SPF, DKIM) | Codes par e-mail non envoyés |
| SMS | `ORANGE_SMS_CLIENT_ID`, `ORANGE_SMS_CLIENT_SECRET`, `ORANGE_SMS_SENDER_PHONE` | API SMS Orange (developer.orange.com), numéro expéditeur validé | Codes par SMS non envoyés |
| Tâche planifiée | `CRON_SECRET` | Générer une valeur avec `openssl rand -hex 32` | `/api/cron` répond 503 |

Adresses de webhook à déclarer chez chaque prestataire :

- `https://<domaine>/api/webhooks/wave`
- `https://<domaine>/api/webhooks/orange-money?token=<ORANGE_MONEY_WEBHOOK_TOKEN>`
- `https://<domaine>/api/webhooks/card` (PayDunya renseigne cette adresse automatiquement dans chaque facture)

**Avant d'ouvrir au public**, faire une vraie transaction de faible montant avec chaque prestataire, puis la rembourser. Les tests automatisés utilisent un faux prestataire local : ils valident le code, pas le contrat marchand.

---

## 5. Décisions juridiques et administratives à prendre

Ces points ne peuvent pas être décidés par le code :

1. **Identité de l'exploitant.** Raison sociale, NINEA, RCCM et adresse du siège. Ils se saisissent dans *Administration → Paramètres → Informations légales* et s'affichent dans les conditions générales.
2. **Conditions générales et confidentialité.** Les textes fournis décrivent le fonctionnement réel, mais ce sont des **documents de travail**. Ils doivent être validés par un juriste au regard du droit sénégalais.
3. **Données personnelles.** Formalités auprès de la CDP (Commission de protection des données personnelles, loi n° 2008-12). L'application stocke des pièces d'identité et des permis.
4. **Encaissement pour compte de tiers.** Faire vérifier le schéma « CarExpress encaisse puis reverse » avec les prestataires de paiement et un conseil. Selon le contrat, des comptes séquestres ou des paiements fractionnés peuvent être exigés.
5. **Assurance partenaire.** Signer le contrat avec l'assureur, puis saisir sa référence et cocher « Contrat confirmé » dans *Paramètres → Assureurs partenaires*. Sans cela, l'option reste indisponible.
6. **Politiques d'annulation.** Valider les règles par défaut (flexible, modérée, stricte), modifiables dans *Paramètres*.
7. **Traduction wolof.** La faire relire par un locuteur natif.

---

## 6. Déploiement (Vercel + Supabase)

1. Créer le projet Supabase (région la plus proche : Europe), puis le bucket Storage **privé** `carexpress`. Dans *API settings*, ne pas exposer le schéma `cx`. Toutes les tables ont la sécurité au niveau des lignes (RLS) activée sans politique, et les droits des rôles `anon` et `authenticated` sont retirés.
2. Lancer les migrations : `DATABASE_URL=… npm run db:migrate`.
3. Créer le premier administrateur avec `npm run db:admin`.
4. Projet Vercel : *Root Directory* = `carexpress`. Saisir les variables du §4. `vercel.json` fixe la région `cdg1` et la tâche planifiée.
5. **Tâche planifiée.**
   - `vercel.json` appelle `/api/cron` une fois par jour à 04:00 UTC, ce qui est compatible avec l'offre gratuite.
   - Sur une offre Pro, passer à toutes les 15 minutes (`*/15 * * * *`).
   - Les délais de paiement expirés sont de toute façon libérés à chaque consultation : recherche, réservation, tableaux de bord.
6. Configurer les webhooks des prestataires (§4), puis faire une transaction réelle de contrôle.

### État actuel du déploiement (décembre 2026)

| Élément | État |
|---|---|
| Supabase, projet `carexpress` (réf. `eczsbxpjcasvgczfxpzo`, Paris) | Base installée (migrations 0001 à 0007), bucket privé `carexpress` créé |
| Vercel, projet `carexpress` (équipe msd-tech) | En ligne : https://carexpress-puce.vercel.app, région des fonctions `cdg1` |
| Variables Vercel saisies | `NEXT_PUBLIC_SITE_URL`, `STORAGE_DRIVER`, `SUPABASE_URL`, `STORAGE_BUCKET`, `PAYDUNYA_MODE`, `ORANGE_MONEY_BASE_URL`, `ORANGE_MONEY_MERCHANT_NAME`, `ORANGE_SMS_SENDER_NAME`, `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| Connexion de l'application à la base | Rôle dédié `cx_app` (connexion, `BYPASSRLS`, droits limités aux données du schéma `cx`, sans droit de modifier la structure). `DATABASE_URL` = `postgresql://cx_app.eczsbxpjcasvgczfxpzo:…@aws-1-eu-west-3.pooler.supabase.com:6543/postgres` (mode *transaction*, obligatoire sur Vercel : le mode *session* port 5432 est limité à 15 connexions). Les migrations se lancent avec le rôle `postgres`. Vérifié : `/api/v1/cities` et la page d'accueil lisent la base en production. |
| Reste à saisir par le propriétaire | `CRON_SECRET` (tâches planifiées), puis les clés des prestataires (§4) |
| Lien GitHub → Vercel | Non relié : le compte GitHub connecté à Vercel n'a pas accès au dépôt. Le code est envoyé directement à Vercel. |

Premier administrateur : créer un compte normal sur le site, puis lui donner les droits de super-administrateur (`insert into cx.admin_members(user_id, is_super) select id, true from cx.users where email = '…'`), ou utiliser `npm run db:admin`.

---

## 7. Tests

| Commande | Contenu |
| --- | --- |
| `npm test` | Tests unitaires et tests en base : chaque fichier crée une base PostgreSQL vierge, applique les **vraies migrations** et appelle les **vrais services** |
| `npm run test:e2e` | Navigateur réel (Playwright / Chromium) contre l'application lancée, sur ordinateur et sur mobile (iPhone 13) |

Les tests en base couvrent l'authentification, les annonces, les devis et commissions, les réservations (y compris la double réservation en parallèle), les paiements, les annulations, les versements, les avis, l'administration, les webhooks et le cron.

Les tests e2e couvrent les espaces client, propriétaire et administrateur, la réservation, l'authentification et l'API v1.

Prérequis des tests e2e :

- `npm run dev` avec `CX_DEV_EXPOSE_CODES=1`, sur une base migrée puis remplie par `npm run db:seed`.
- **Base locale uniquement** : les tests remettent à zéro les limites anti-abus.
- Variables : `TEST_PG_ADMIN_URL` (tests en base) et `BASE_URL` (e2e, par défaut `http://localhost:3100`).

---

## 8. Architecture

```
carexpress/
  db/migrations/          schéma cx, fonctions métier PL/pgSQL (réservation, paiement, annulation, soldes…), données de référence, droits
  src/server/             accès base, session, validation, erreurs, stockage, messagerie, prestataires de paiement
  src/server/services/    services métier (auth, véhicules, réservations, documents, social, propriétaire, admin)
  src/app/(site)/         pages : accueil, recherche, fiche, réservation, compte, proprietaire, admin, aide, CGU…
  src/app/api/v1/         API JSON pour les applications mobiles (jeton Bearer)
  src/app/api/webhooks/   notifications Wave, Orange Money, PayDunya
  src/app/api/cron/       maintenance planifiée
  src/i18n/messages/      fr (référence), en, wo
  tests/unit, tests/db, tests/e2e
```

Principes :

- **Règles critiques en base.** Disponibilité, montants, commissions, transitions de statut et remboursements sont dans des fonctions PostgreSQL transactionnelles. Une contrainte d'exclusion sur les périodes interdit toute double réservation.
- **Paiements confirmés par le prestataire.** Une réservation n'est confirmée que sur un résultat vérifié : webhook signé, puis état relu chez le prestataire. Le retour du navigateur ne confirme jamais rien.
- **Fichiers privés.** Ils sont servis par `/api/v1/files/…` avec contrôle des droits. Les pièces d'identité ne sont visibles que par leur titulaire et par les administrateurs ayant la permission « Documents ».
- **Journal d'audit.** Chaque action d'administration y est enregistrée.
- **Anti-abus.** Limites de débit par IP et par compte. Nombre de réservations en attente et en espèces non réglées plafonné. Verrouillage après des échecs de connexion.

### API mobile (`/api/v1`)

Toutes les réponses ont la forme `{ "data": … }` ou `{ "error": { "code", "message", "fields?" } }`.

Les routes authentifiées exigent l'en-tête `Authorization: Bearer <jeton>`. Les cookies du site sont refusés, ce qui empêche les requêtes intersites forgées.

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Renvoie `{ token, user }` |
| POST | `/auth/logout` | Révoque le jeton |
| POST | `/auth/send-code`, `/auth/verify` | Vérification de l'e-mail et du téléphone |
| POST | `/auth/password-reset` | `{ identifier }` envoie un code. `{ identifier, code, password }` change le mot de passe |
| GET, PATCH | `/me` | Profil, vérifications, compteurs non lus |
| GET | `/cities` | Villes et quartiers |
| GET | `/vehicles?…` | Recherche (mêmes filtres que `/voitures`) |
| GET | `/vehicles/{id}` | Fiche publique |
| POST | `/quote` | Devis et disponibilité |
| GET, POST | `/bookings` | Liste et création. Paiement en ligne : la réponse contient `paymentUrl` à ouvrir |
| GET | `/bookings/{id}` | Détail |
| POST | `/bookings/{id}/cancel` | Annulation |
| GET | `/favorites` | Liste des favoris |
| POST | `/favorites/{vehicleId}` | Ajoute ou retire un favori |
| GET, POST | `/notifications` | Liste, marquer comme lu |
| GET | `/files/photo/{id}` | Photo d'une annonce publiée |
