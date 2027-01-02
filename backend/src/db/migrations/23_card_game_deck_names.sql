-- Nom lisible par deck pour les onglets et les posts de topic.

ALTER TABLE `card_game`
  ADD COLUMN `name` varchar(80) NOT NULL DEFAULT '' AFTER `deck_type`;

UPDATE `card_game` SET `name` = CONCAT('Sans nom ', `id`) WHERE `name` = '';
