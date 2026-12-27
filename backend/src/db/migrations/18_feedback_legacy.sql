-- Harmonisation Unicode des tables legacy et rattachement des anciens feedbacks.
-- « Général » n'est pas un tag rapide : les trois tags rapides initiaux restent
-- Bugs, Fonctionnalité et Petite demande.

ALTER TABLE `feedback` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `feedback_comment` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `feedback_vote` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `feedback_tag` (`name`, `is_quick_access`)
SELECT 'Général', 0
WHERE NOT EXISTS (SELECT 1 FROM `feedback_tag` WHERE `name` = 'Général');

INSERT IGNORE INTO `feedback_tag_assignment` (`feedback_id`, `tag_id`)
SELECT f.id, t.id
FROM `feedback` f
INNER JOIN `feedback_tag` t ON t.name = 'Général'
LEFT JOIN `feedback_tag_assignment` a ON a.feedback_id = f.id
WHERE a.feedback_id IS NULL;
