-- Shoppy Learning — contenu de départ (modifiable depuis /admin/formation). Rejouable sans doublon.
insert into public.learning_courses (slug, title, summary, level, position) values
  ('bien-demarrer', 'Bien démarrer sur Shoppy', 'Créer une boutique qui inspire confiance et publier ses premiers produits.', 'debutant', 1),
  ('vendre-plus', 'Vendre plus avec Shoppy AI', 'Lire ses chiffres, fixer ses prix, promouvoir et fidéliser.', 'avance', 2)
on conflict (slug) do nothing;

insert into public.learning_lessons (course_id, slug, position, title, summary, minutes, action_href, action_label, steps) values
((select id from public.learning_courses where slug = 'bien-demarrer'), 'boutique-de-confiance', 1, 'Une boutique qui inspire confiance',
 'Logo, description, coordonnées : ce que regarde un client avant de commander.', 4, '/vendeur/boutique', 'Compléter ma boutique',
 '[{"title":"Un logo lisible","text":"Utilisez un logo carré sur fond uni, lisible même en tout petit. À défaut, une photo nette de votre devanture."},
   {"title":"Une description concrète","text":"En trois phrases : ce que vous vendez, depuis quand, comment vous livrez. Exemple : « Tenues sur mesure depuis 2015, livraison à Dakar en 48 h »."},
   {"title":"Des coordonnées professionnelles","text":"Indiquez un numéro WhatsApp que vous consultez souvent. Répondre vite améliore votre badge « Très réactif »."}]'),
((select id from public.learning_courses where slug = 'bien-demarrer'), 'photos-qui-vendent', 2, 'Des photos qui vendent',
 'Lumière, fond, angles : prendre de bonnes photos avec un téléphone.', 5, '/vendeur/ia/creer', 'Essayer avec Shoppy AI',
 '[{"title":"La lumière du jour","text":"Photographiez près d''une fenêtre, sans flash. Évitez le soleil direct qui crée des ombres dures."},
   {"title":"Un fond simple","text":"Un drap blanc, un mur clair ou une table en bois suffisent. Le produit doit être le seul sujet."},
   {"title":"Plusieurs angles","text":"Face, dos, détail (matière, étiquette) et le produit porté ou utilisé. Shoppy AI analyse jusqu''à 4 photos."}]'),
((select id from public.learning_courses where slug = 'bien-demarrer'), 'fiche-produit', 3, 'Une fiche produit complète',
 'Titre, description, prix, stock : les informations qui évitent les questions.', 4, '/vendeur/produits/nouveau', 'Ajouter un produit',
 '[{"title":"Un titre précis","text":"Type de produit + marque ou matière + atout. Exemple : « Robe wax coupe droite – coton, tailles S à XL »."},
   {"title":"Les réponses avant les questions","text":"Tailles, couleurs, dimensions, état (neuf ou occasion), délai de livraison."},
   {"title":"Un stock à jour","text":"Indiquez la quantité réelle. Un produit en rupture affiché « en stock » fait perdre la confiance."}]'),
((select id from public.learning_courses where slug = 'vendre-plus'), 'lire-ses-chiffres', 1, 'Lire ses chiffres',
 'Consultations, commandes, conversion : comprendre ce qui se passe.', 5, '/vendeur/ia/ventes', 'Voir mes ventes',
 '[{"title":"Consultation n''est pas achat","text":"Une consultation montre un intérêt. Seules les commandes terminées sont des ventes."},
   {"title":"La conversion","text":"Commandes ÷ consultations. Un produit très consulté qui ne se vend pas a souvent un problème de prix, de photo ou de livraison."},
   {"title":"Comparer des périodes","text":"Comparez 30 jours avec les 30 précédents avant de conclure : un seul jour ne veut rien dire."}]'),
((select id from public.learning_courses where slug = 'vendre-plus'), 'prix-et-marge', 2, 'Fixer un prix rentable',
 'Coût d''achat, frais, marge : ne jamais vendre à perte.', 5, '/vendeur/ia/prix', 'Calculer mes marges',
 '[{"title":"Le coût complet","text":"Coût d''achat + emballage + transport par unité. Renseignez-le dans « Mes prix » : il reste privé."},
   {"title":"La marge","text":"Prix de vente − coût complet. Une promotion de 20 % sur un produit à 25 % de marge ne vous laisse presque rien."},
   {"title":"Les offres groupées","text":"Proposez ensemble des produits souvent achetés ensemble : le client économise, vous vendez plus par commande."}]'),
((select id from public.learning_courses where slug = 'vendre-plus'), 'promouvoir', 3, 'Promouvoir sur WhatsApp, Facebook et TikTok',
 'Choisir le bon produit, le bon message et le bon moment.', 6, '/vendeur/ia/publicite', 'Préparer une publicité',
 '[{"title":"Le bon produit","text":"Promouvez un produit qui convertit déjà bien et dont le stock suit."},
   {"title":"Un message simple","text":"Le produit, le prix, un avantage (livraison, garantie) et comment commander. Shoppy AI prépare les textes pour vous."},
   {"title":"Une vidéo courte","text":"10 à 30 secondes, filmée au téléphone : montrer le produit utilisé convainc plus qu''une photo."}]')
on conflict (course_id, slug) do nothing;

insert into public.learning_quiz (lesson_id, position, question, options, correct, explanation)
select l.id, q.pos, q.question, q.options::jsonb, q.correct, q.explanation
from (values
  ('boutique-de-confiance', 1, 'Quelle description de boutique est la plus efficace ?', '["« Bienvenue dans ma boutique ! »","« Tenues sur mesure depuis 2015, livraison à Dakar en 48 h »","« Les meilleurs prix du Sénégal »"]', 1, 'Elle dit ce que vous vendez, depuis quand et comment vous livrez, sans promesse invérifiable.'),
  ('boutique-de-confiance', 2, 'Pourquoi répondre vite aux commandes ?', '["Ce n''est pas important","Pour obtenir le badge « Très réactif » et rassurer les clients","Pour payer moins cher l''abonnement"]', 1, 'Le badge est calculé sur vos temps de réponse réels et rassure les acheteurs.'),
  ('photos-qui-vendent', 1, 'Quelle est la meilleure lumière pour photographier un produit ?', '["Le flash du téléphone","La lumière du jour près d''une fenêtre","Une lampe colorée"]', 1, 'La lumière naturelle douce montre les vraies couleurs, sans reflets.'),
  ('photos-qui-vendent', 2, 'Combien de photos ajouter ?', '["Une seule suffit","Plusieurs angles : face, dos, détail, produit utilisé","Aucune, la description suffit"]', 1, 'Chaque angle répond à une question du client avant qu''il la pose.'),
  ('fiche-produit', 1, 'Quel titre est le plus utile ?', '["« Robe »","« Robe wax coupe droite – coton, tailles S à XL »","« SUPER PROMO ROBE !!! »"]', 1, 'Un titre précis est mieux trouvé dans la recherche et rassure.'),
  ('fiche-produit', 2, 'Un produit est en rupture. Que faire ?', '["Le laisser « en stock »","Indiquer « rupture » ou « sur commande »","Le supprimer avec son historique"]', 1, 'Une disponibilité exacte évite les commandes impossibles et les avis négatifs.'),
  ('lire-ses-chiffres', 1, '100 consultations et 0 commande : que conclure ?', '["Le produit s''est vendu 100 fois","Le produit intéresse mais quelque chose bloque l''achat","Il faut supprimer le produit"]', 1, 'L''intérêt existe : vérifiez le prix, les photos, la description et les frais de livraison.'),
  ('lire-ses-chiffres', 2, 'Qu''est-ce qu''une vente sur Shoppy ?', '["Une consultation","Un ajout au panier","Une commande terminée"]', 2, 'Seules les commandes terminées comptent comme ventes.'),
  ('prix-et-marge', 1, 'Coût complet 7 000 F, prix 10 000 F. Quelle est la marge ?', '["3 000 F (30 %)","10 000 F","7 000 F"]', 0, 'Marge = prix − coût complet = 3 000 F, soit 30 % du prix.'),
  ('prix-et-marge', 2, 'Même produit avec 30 % de réduction : que se passe-t-il ?', '["Vous gagnez plus","Vous vendez à 7 000 F, sans aucun bénéfice","Rien ne change"]', 1, '10 000 F − 30 % = 7 000 F = votre coût : la promotion ne vous rapporte rien.'),
  ('promouvoir', 1, 'Quel produit promouvoir en priorité ?', '["Un produit en rupture","Un produit qui convertit bien et dont le stock suit","Le produit le plus cher"]', 1, 'Une publicité sur un produit indisponible fait perdre de l''argent et des clients.'),
  ('promouvoir', 2, 'Que doit contenir un message WhatsApp de vente ?', '["Seulement des emojis","Le produit, le prix, un avantage et comment commander","Un long texte sans prix"]', 1, 'Un message clair et complet permet au client de décider tout de suite.')
) as q(lesson_slug, pos, question, options, correct, explanation)
join public.learning_lessons l on l.slug = q.lesson_slug
where not exists (select 1 from public.learning_quiz x where x.lesson_id = l.id and x.position = q.pos);
