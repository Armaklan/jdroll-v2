-- 2026-11-13 : correcteur grammatical LanguageTool (feature flip grammar-checker)
-- La fonctionnalité (POST /api/grammar/check + correcteur dans l'éditeur Wysiwyg)
-- n'est accessible que lorsque le feature flip est activé. Désactivé par défaut.
-- À exécuter sur une base existante (une base créée avec data/create.sql + seed.sql est déjà à jour).

INSERT INTO `feature_flip` (`name`, `description`, `enabled`)
SELECT 'grammar-checker', 'Correcteur grammatical LanguageTool intégré à l''éditeur Wysiwyg', 0
WHERE NOT EXISTS (SELECT 1 FROM `feature_flip` WHERE `name` = 'grammar-checker');
