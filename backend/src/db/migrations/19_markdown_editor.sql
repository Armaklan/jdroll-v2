-- 2026-12-29 : éditeur Markdown optionnel pour les messages
-- 0 = WYSIWYG/HTML (comportement historique), 1 = Markdown.
-- Le feature flip est désactivé par défaut ; les posts Markdown restent lisibles.

ALTER TABLE `user`
  ADD COLUMN `default_editor` varchar(20) NOT NULL DEFAULT 'wysiwyg' AFTER `birthDate`;

ALTER TABLE `draft`
  ADD COLUMN `editor` int(1) NOT NULL DEFAULT '0' AFTER `content`;

INSERT INTO `feature_flip` (`name`, `description`, `enabled`)
SELECT 'markdown-editor', 'Éditeur Markdown avec aperçu visuel et switch WYSIWYG pour les messages', 0
WHERE NOT EXISTS (SELECT 1 FROM `feature_flip` WHERE `name` = 'markdown-editor');
