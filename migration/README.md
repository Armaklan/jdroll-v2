# Migration EspritJDR -> JdRoll 2.0

Outil de migration des données du site EspritJDR (base `espritjdr`) vers JdRoll 2.0
(base `jdroll`), sur le même serveur MySQL.

## Périmètre actuel

Pour une campagne espritjdr donnée (argument `--campaign-id`) :

| EspritJDR                       | JdRoll                                        |
| ------------------------------- | --------------------------------------------- |
| `campagne`                       | `campagne` + `campagne_config`                |
| `espace_campagne` (+ `espace_section` + `groupe_campagne`) | `sections` (libellés joints par ` > `)  |
| `theme_groupe`                    | `topics` (libellé du thème seul)             |
| `droits_espace` / `droits_section` / `droits_groupe` / `droits_theme` | visibilité des topics et lecteurs `can_read` |
| `post_theme`                    | `posts`                                       |
| `hj_post` (+ `hj_post_reponse`) | bloc `[private=...]` ajouté au contenu du post principal |
| `demande_jet`                   | `dicer` + post de jet de dés (carte du site)   |
| `generateur_fiche` (option `--fiche-id`) | fiche codée jdroll : `campagne_config.template_img` + `template_fields` + `text_color` |

- Un compte technique jdroll (par défaut `EspritJDR`) est créé s'il n'existe pas :
  il devient MJ de toutes les campagnes migrées et auteur par défaut des posts.
  Un post dont l'intervenant est rattaché à un utilisateur jdroll connu est
  attribué à cet utilisateur.
- **Rattachement aux utilisateurs jdroll existants** (par pseudo de l'utilisateur
  espritjdr lié à l'intervenant) :
  - le fichier `users.csv` (`pseudo_espritjdr;id_jdroll`) permet de forcer la
    correspondance avec un identifiant jdroll ; la recherche dans ce fichier ne
    tient pas compte de la casse et est effectuée avant la recherche par pseudo
    dans la base jdroll, qui reste le repli pour les pseudos absents du CSV ;
  - un CREA (type 1) unique dont le pseudo existe côté jdroll devient MJ de la
    campagne (sinon le compte technique reste MJ) ; un utilisateur lié à la
    fois au CREA et à un MJ (type 2) est considéré simplement MJ : il n'est pas
    ajouté à `campagne_participant` ;
  - les MJ (type 2) dont le pseudo existe côté jdroll sont ajoutés à la campagne
    comme MJ assistants (`campagne_participant.statut = 2`) ;
  - les intervenants importés (PJ type 3, PNJ type 4) dont le pseudo existe côté
    jdroll : le personnage migré lui est associé (`personnages.user_id`) et il est
    ajouté aux participants de la campagne (validé, `statut = 1`) — sauf s'il est
    le MJ identifié de la campagne, qui n'est pas participant (le MJ y est par
    défaut) ; ses personnages et ses posts lui restent néanmoins attribués.
- Les statuts sont convertis (préparation -> 3, ouverte -> 0, fermée/bloquée -> 2, pause -> 1).
- Les entités HTML des libellés sont décodées (`R&egrave;gles` -> `Règles`).
- Les espaces sans contenu (aucun groupe) ne génèrent pas de section jdroll ;
  de même, les groupes sans thème ne génèrent pas de section. Une section
  jdroll correspond donc à un groupe espritjdr : son libellé joint
  `espace > intercalaire > groupe` (intercalaire omis si absent, `Sans espace`
  pour un groupe orphelin), et les topics y reprennent le libellé du thème seul.
- **Jets de dés** (`demande_jet`) : chaque demande rattachée à la campagne devient
  une ligne `dicer` (description = titre du jet, résultat = rendu historique
  nettoyé, les images de dés espritjdr devenant la notation `dN ( V )` rendue en
  dés vectoriels par jdroll ; date de création = celle du post lié, sinon
  l'heure de la migration ; utilisateur = joueur jdroll de l'intervenant
  destinataire, sinon le compte technique). Les demandes liées à un post
  deviennent en plus un post de jet de dés (même carte que sur le site, sans
  auteur), inséré juste après le post lié ; si le post lié était déjà migré, le
  post de jet est ajouté en fin du topic du post lié.
- Les topics issus de groupes fermés ou archivés sont créés fermés (`is_closed`).
- **Droits des topics** : `espace_campagne.acces_restreint` définit le caractère
  de l'espace (`0` = public, `1` = privé). Pour un espace privé, le droit défini
  le plus proche est appliqué dans l'ordre thème -> groupe -> section -> espace,
  sans intersection avec les droits des parents : un descendant peut donc étendre
  les utilisateurs autorisés, sans rendre le topic public. Les droits propres à
  un espace public sont ignorés ; les droits thème -> groupe -> section peuvent
  toujours restreindre ses topics. Sans aucun droit dans la branche d'un espace
  privé, seuls les intervenants MJ (CREA et MJ assistants) sont autorisés. Les
  utilisateurs jdroll retrouvés pour les intervenants autorisés sont ajoutés à
  `can_read`. Le MJ propriétaire a déjà accès automatiquement. Sans espace
  restreint ni droit enfant, le topic reste public. Un intervenant sans compte
  jdroll correspondant ne peut pas être ajouté aux lecteurs.
- **Fiches du générateur** (`generateur_fiche`, option `--fiche-id`) : la fiche
  XML choisie est convertie en fiche codée jdroll et appliquée à la campagne
  migrée (`template_img` = image de fond de la fiche, téléchargée dans `files/`
  sauf `--noimg` ; `text_color` = `txtcouleur` racine ; `template_fields` =
  un champ par `text`/`total`/`titre` et une zone de texte par `area`, positions
  et tailles mises à l'échelle du canvas jdroll : les fiches espritjdr sont
  affichées en 845px de large, le canvas jdroll en 800px). La fiche est une configuration de campagne côté
  jdroll, pas de personnage. Le lien campagne -> fiche n'existe pas en base
  espritjdr : il passe par le système de jeu (`campagne.jeu_ID` ->
  `jeu.ficheXML`), les fiches de `generateur_fiche` étant personnelles à un
  utilisateur. Les fonctionnalités espritjdr sans équivalent jdroll (onglets,
  cases à cocher, boutons radio, jets liés aux champs, mise en forme par
  champ...) sont listées dans [FONCTIONNALITES_NON_MIGREES.md](./FONCTIONNALITES_NON_MIGREES.md)
  et recensées dans le rapport de migration.

## Idempotence

La table `espritjdr_migration` (créée automatiquement dans la base jdroll) mémorise
la correspondance source -> cible. Une campagne déjà migrée entraîne une erreur,
et une migration interrompue peut être relancée : les éléments déjà migrés sont ignorés.

## Utilisation

```bash
cp .env.example .env   # adapter la connexion MySQL
npm run migrate -- --campaign-id 1356 [--fiche-id 8] [--force] [--noimg]
```

- `--fiche-id` : convertit la fiche du générateur espritjdr (identifiant
  `generateur_fiche.ID`) en fiche codée jdroll et l'applique à la campagne
  migrée.

- `--force` : supprime la campagne jdroll déjà migrée puis la réimporte intégralement.
- `--noimg` : ne télécharge pas les images (avatars et images inline) ; les liens
  d'origine espritjdr sont conservés tels quels.

## Tests

```bash
npm test
```
