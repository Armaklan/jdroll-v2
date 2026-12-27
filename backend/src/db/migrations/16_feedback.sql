-- Module Feedback : statut de modération, tags et tags en accès rapide.
-- L'ancien feedback_vote.id identifie le feedback : la clé primaire composite
-- (id, user_id) devient ainsi (feedback_id, user_id) et garantit un vote maximum
-- par utilisateur et par feedback, y compris lors de requêtes concurrentes.

ALTER TABLE `feedback`
  ADD COLUMN `status` enum('nouveau','planifie','rejete') NOT NULL DEFAULT 'nouveau' AFTER `closed`;

ALTER TABLE `feedback_vote`
    CHANGE COLUMN `id` `feedback_id` INT NOT NULL AUTO_INCREMENT

CREATE TABLE IF NOT EXISTS `feedback_tag` (
  `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  `is_quick_access` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `UNIQ_FEEDBACK_TAG_NAME` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `feedback_tag_assignment` (
  `feedback_id` int(10) UNSIGNED NOT NULL,
  `tag_id` int(10) UNSIGNED NOT NULL,
  PRIMARY KEY (`feedback_id`,`tag_id`),
  KEY `IDX_FEEDBACK_TAG_ASSIGNMENT_TAG` (`tag_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `feedback_tag` (`name`, `is_quick_access`)
SELECT 'Bugs', 1
WHERE NOT EXISTS (SELECT 1 FROM `feedback_tag` WHERE `name` = 'Bugs');

INSERT INTO `feedback_tag` (`name`, `is_quick_access`)
SELECT 'Fonctionnalité', 1
WHERE NOT EXISTS (SELECT 1 FROM `feedback_tag` WHERE `name` = 'Fonctionnalité');

INSERT INTO `feedback_tag` (`name`, `is_quick_access`)
SELECT 'Petite demande', 1
WHERE NOT EXISTS (SELECT 1 FROM `feedback_tag` WHERE `name` = 'Petite demande');
