-- Jeu de cartes expérimental par campagne (feature flip card-games, désactivé par défaut).
-- Une ligne card_game par campagne configurée : type de deck, quatre réglages de
-- mains/visibilité, état complet en JSON (cartes, pioche, défausse, mains, historique
-- des cartes jouées) et version optimiste pour les mises à jour concurrentes.
-- À exécuter sur une base existante (une base créée avec data/create.sql est déjà à jour).

CREATE TABLE IF NOT EXISTS `card_game` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `campagne_id` int(10) UNSIGNED NOT NULL,
  `deck_type` enum('32','54','tarot','custom') NOT NULL,
  `players_hand_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `players_hand_public` tinyint(1) NOT NULL DEFAULT '0',
  `mj_hand_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `mj_hand_public` tinyint(1) NOT NULL DEFAULT '0',
  `state` longtext NOT NULL,
  `version` int(10) UNSIGNED NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UNIQ_CARD_GAME_CAMPAIGN` (`campagne_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `feature_flip` (`name`, `description`, `enabled`)
SELECT 'card-games', 'Jeu de cartes expérimental par campagne (decks 32/54/tarot/personnalisé, mains, pioche, défausse et posts de topic)', 0
WHERE NOT EXISTS (SELECT 1 FROM `feature_flip` WHERE `name` = 'card-games');
