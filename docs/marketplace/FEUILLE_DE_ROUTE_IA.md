# Feuille de route — Shoppy AI, moteur de la plateforme (2026-11-28)

Règles : budget zéro (aucun service payant sans accord), aucune donnée inventée, validation du vendeur avant toute publication ou modification, mobile d'abord, animations rares et utiles.

## A. Positionnement
1. Shoppy AI = copilote de chaque vendeur ET conseiller de chaque acheteur.
2. L'IA doit être visible partout, pas cachée dans un menu.

## B. Failles à corriger
1. Rien pour les acheteurs : recherche en langage naturel, comparaison, résumé des avis.
2. Tableau de bord vendeur : s'ouvrir sur « Vos 3 actions du jour ».
3. Démarrage à vide : calendrier commercial sénégalais (Tabaski, Korité, Magal, rentrée, fêtes de fin d'année, Saint-Valentin) avec campagnes prêtes à l'emploi.
4. Nouveau vendeur : boutique et première fiche à partir de 3 photos, en 5 minutes.
5. Retour 👍/👎 sur chaque texte généré.
6. Contrôle IA des annonces avant publication (produits interdits, arnaques, photos volées).
7. Quotas lisibles : « 18 fiches restantes ce mois ».

## C. Manques commerce et logistique
1. Paiement Wave / Orange Money intégré (accès marchand, frais : à valider).
2. WhatsApp au cœur : commande, export du catalogue, réponses préparées par l'IA.
3. Affiche WhatsApp automatique (photo, prix, logo, texte) — gratuit.
4. Relance des paniers abandonnés, avec l'accord du client.
5. Livraison : suivi, partenaires livreurs (Paps, Tiak-Tiak, Yango), frais par zone.
6. Application installable (PWA) + version légère — gratuit.
7. Interface en wolof.
8. Parrainage vendeurs : 1 mois offert par filleul abonné.
9. Provenance des visites (WhatsApp, Facebook, TikTok).
10. Vérification d'identité des vendeurs.
11. Notifications push (gratuit) ; SMS et WhatsApp payants (à valider).
12. Coupons et promotions.

## D. L'IA pour vendre plus
1. Score de vente par produit + « améliorer en 1 clic ».
2. Prix conseillé à la création de la fiche.
3. Alertes de demande (« 12 personnes ont cherché X »).
4. Pack de contenus de la semaine (5 statuts WhatsApp chaque lundi).
5. Assistant acheteur sur chaque fiche.
6. Message vocal → fiche produit en wolof (transcription payante : à valider).

## E. Visuel et animations
1. Illustrations des catégories (dessinées, sans coût).
2. Chiffres du tableau de bord qui défilent (0,6 s, désactivé si « réduire les animations »).

## Ordre de travail
E1, E2, B2, B3, C3, B1, B6, C6, puis B4, B5, B7, D1-D5, C2, C4, C8, C9, C7, C5, C10, C12.
À valider avant (payant) : C1, C11 (SMS et WhatsApp), D6.

## État au 2026-11-28 (livré, sur le site protégé)

| Point | État | Remarque |
| --- | --- | --- |
| E1 illustrations | Fait | 8 SVG dessinés, sans coût |
| E2 chiffres animés | Fait | CountUp 0,6 s, désactivé si « réduire les animations » |
| B2 3 actions du jour | Fait | Calculées sur les données, sans appel d'IA |
| B3 calendrier | Fait | Dates religieuses estimées et signalées comme telles |
| C3 affiche WhatsApp | Fait | Canvas 1080 × 1920, partage natif |
| B1 acheteurs | Fait | Recherche en langage naturel (sans IA), comparaison de 3 produits, résumé des avis |
| B6 contrôle des annonces | Fait (termes à risque) | Photos volées : non détectées (empreinte d'image à ajouter) |
| C6 PWA | Fait | Manifeste, icônes, service worker, page hors connexion |
| B4 première fiche | Fait | Redirection vers « Nouveau produit » avec Shoppy AI et guide en 3 étapes |
| B5 👍/👎 | Fait | Satisfaction par tâche dans /admin/ia |
| B7 quotas lisibles | Fait | « Il vous reste N fiches ce mois-ci » |
| D1 score de vente | Fait | Qualité, conversion, intérêt, disponibilité |
| D2 prix conseillé | Fait | Prix observés dans la catégorie |
| D3 alertes de demande | Fait | Dans « Vos 3 actions du jour » |
| D4 pack de la semaine | Fait | 5 statuts WhatsApp (quota publicités) |
| D5 assistant acheteur | Fait | Réponses tirées de la fiche ; plafond 500/jour, 6 questions/10 min par visiteur |
| C2 WhatsApp | Fait | Catalogue à copier, réponses rapides, liens avec origine |
| C4 rappel panier | Fait (sur l'appareil) | Relance à distance : nécessite SMS ou WhatsApp payants |
| C8 parrainage | Fait | 1 mois offert au premier paiement validé du filleul |
| C9 provenance | Fait | WhatsApp, Facebook, Instagram, TikTok, direct |
| C7 wolof | Bêta | Menu, accueil et boutons d'achat ; à faire relire par un locuteur |
| C5 livraison | Fait (suivi manuel) | Intégration des API livreurs : à étudier avec les partenaires |
| C10 identité | Fait | Document en stockage privé, validation dans /admin/verifications |
| C12 coupons | Fait | Calcul en base, formules Pro et Business |
| C1, C11 (SMS, WhatsApp), D6 | Non commencés | Payants : en attente de votre accord |
