-- Plusieurs decks par campagne, avec réglages et état optimiste indépendants.
-- hand_enabled NULL conserve l'ancien fonctionnement MJ/joueurs séparé ;
-- 0/1 active le nouveau réglage global lors de l'édition multi-decks.

ALTER TABLE `card_game`
  DROP INDEX `UNIQ_CARD_GAME_CAMPAIGN`,
  ADD INDEX `IDX_CARD_GAME_CAMPAIGN` (`campagne_id`);

ALTER TABLE `card_game`
  ADD COLUMN `hand_enabled` tinyint(1) NULL DEFAULT NULL AFTER `mj_hand_public`,
  ADD COLUMN `is_private` tinyint(1) NOT NULL DEFAULT '0' AFTER `hand_enabled`,
  ADD COLUMN `allowed_user_ids` longtext NULL AFTER `is_private`,
  ADD COLUMN `discard_enabled` tinyint(1) NOT NULL DEFAULT '1' AFTER `allowed_user_ids`;
