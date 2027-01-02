import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations, loadMigrations, Migration, MigrationDb } from './migrations.js';

interface RecordedCall {
  sql: string;
  params: any[];
}

function writeMigrationFile(dir: string, filename: string, content: string): void {
  fs.writeFileSync(path.join(dir, filename), content);
}

describe('loadMigrations', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jdroll-migrations-'));
  });

  it('charge un fichier par version : id et nom dérivés du nom de fichier', () => {
    writeMigrationFile(dir, '11_programmed_sheet.sql', 'ALTER TABLE `t` ADD COLUMN `c` int;\n');

    const migrations = loadMigrations(dir);

    assert.deepEqual(migrations, [{
      id: 11,
      name: 'programmed_sheet',
      statements: ['ALTER TABLE `t` ADD COLUMN `c` int'],
    }]);
  });

  it('sépare les instructions et ignore les commentaires et fichiers non conformes', () => {
    writeMigrationFile(
      dir,
      '12_multi.sql',
      '-- Description de la migration\nALTER TABLE `t`\n  ADD COLUMN `a` int;\n\nINSERT INTO `t` (`a`) VALUES (1);\n'
    );
    writeMigrationFile(dir, 'README.md', 'ignore moi');
    writeMigrationFile(dir, 'notes.txt', 'ignore moi aussi');

    const migrations = loadMigrations(dir);

    assert.deepEqual(migrations, [{
      id: 12,
      name: 'multi',
      statements: ['ALTER TABLE `t`\n  ADD COLUMN `a` int', 'INSERT INTO `t` (`a`) VALUES (1)'],
    }]);
  });

  it('trie les migrations par id croissant et rejette les ids en doublon', () => {
    writeMigrationFile(dir, '13_trois.sql', 'SELECT 1;\n');
    writeMigrationFile(dir, '12_deux.sql', 'SELECT 1;\n');
    assert.deepEqual(loadMigrations(dir).map((m) => m.id), [12, 13]);

    writeMigrationFile(dir, '12_doublon.sql', 'SELECT 1;\n');
    assert.throws(() => loadMigrations(dir), /doublon/i);
  });
});

describe('dossier des migrations du projet', () => {
  it('contient un fichier par version, avec des ids uniques et croissants', () => {
    const migrations = loadMigrations();
    const ids = migrations.map((m: Migration) => m.id);
    assert.deepEqual(ids, [...new Set(ids)].sort((a, b) => a - b));
    assert.ok(ids.length > 0);
  });

  it('définit la migration 11 (programmed_sheet) avec la table feature_flip pour compatibilité', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 11);

    assert.ok(migration, 'la migration 11 doit exister');
    assert.equal(migration!.name, 'programmed_sheet');
    const featureFlipCreate = migration!.statements.find((s) => /CREATE TABLE IF NOT EXISTS `feature_flip`/.test(s));
    assert.ok(featureFlipCreate, 'la v11 doit créer feature_flip si absente');
    assert.match(featureFlipCreate!, /`name` varchar\(100\) NOT NULL/);
    assert.match(featureFlipCreate!, /`description` varchar\(500\) DEFAULT NULL/);
    assert.match(featureFlipCreate!, /`enabled` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(featureFlipCreate!, /PRIMARY KEY \(`id`\)/);
    assert.match(featureFlipCreate!, /AUTO_INCREMENT/);
  });

  it('définit la migration 13 (assistant_mj) : feature flip assistant-mj, sans nouvelle table (statut 2 dans campagne_participant)', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 13);

    assert.ok(migration, 'la migration 13 doit exister');
    assert.equal(migration!.name, 'assistant_mj');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /INSERT INTO `feature_flip`/);
    assert.match(statements, /'assistant-mj'/);
    assert.match(statements, /WHERE NOT EXISTS \(SELECT 1 FROM `feature_flip` WHERE `name` = 'assistant-mj'\)/);
    // Le rôle de MJ Assistant repose sur campagne_participant.statut = 2 :
    // aucune nouvelle table ne doit être créée.
    assert.doesNotMatch(statements, /CREATE TABLE/);
    // Nettoyage d'une éventuelle table résiduelle d'une migration 13 antérieure défaillante
    assert.match(statements, /DROP TABLE IF EXISTS `campagne_assistant_mj`/);
  });

  it('définit la migration 14 (graphic_sheet_pages) : colonne sheet_pages sur campagne_config', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 14);

    assert.ok(migration, 'la migration 14 doit exister');
    assert.equal(migration!.name, 'graphic_sheet_pages');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `campagne_config`\s+ADD COLUMN `sheet_pages` longtext AFTER `sheet_definition`/);
  });

  it('définit la migration 12 (chat_notification_settings) avec les réglages de notification dédiés au tchat privé', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 12);

    assert.ok(migration, 'la migration 12 doit exister');
    assert.equal(migration!.name, 'chat_notification_settings');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `user`\s+ADD COLUMN `notif_chat` int\(1\) NOT NULL DEFAULT '1'/);
    assert.match(statements, /ADD COLUMN `mail_chat` int\(1\) NOT NULL DEFAULT '0'/);
  });

  it('définit la migration 16 (feedback) : statuts, tags rapides et un vote unique par utilisateur/feedback', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 16);

    assert.ok(migration, 'la migration 16 doit exister');
    assert.equal(migration!.name, 'feedback');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `feedback`\s+ADD COLUMN `status` enum\('nouveau','planifie','rejete'\) NOT NULL DEFAULT 'nouveau'/);
    assert.match(statements, /ALTER TABLE `feedback_vote` RENAME COLUMN `id` TO `feedback_id`/);
    assert.match(statements, /CREATE TABLE IF NOT EXISTS `feedback_tag`/);
    assert.match(statements, /UNIQUE KEY `UNIQ_FEEDBACK_TAG_NAME` \(`name`\)/);
    assert.match(statements, /CREATE TABLE IF NOT EXISTS `feedback_tag_assignment`/);
    assert.match(statements, /PRIMARY KEY \(`feedback_id`,`tag_id`\)/);
    assert.match(statements, /'Bugs'/);
    assert.match(statements, /'Fonctionnalité'/);
    assert.match(statements, /'Petite demande'/);
  });

  it('définit la migration 17 (feedback_comments) : HTML long et index chronologique des commentaires', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 17);

    assert.ok(migration, 'la migration 17 doit exister');
    assert.equal(migration!.name, 'feedback_comments');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `feedback`\s+MODIFY `content` longtext NOT NULL/);
    assert.match(statements, /ALTER TABLE `feedback_comment`\s+MODIFY `content` longtext NOT NULL/);
    assert.match(statements, /ALTER TABLE `feedback_comment`\s+ADD KEY `IDX_FEEDBACK_COMMENT_FEEDBACK_DATE` \(`feedback_id`,`create_date`\)/);
  });

  it('définit la migration 18 (feedback_legacy) : UTF-8 complet et tag Général pour les anciens feedbacks', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 18);

    assert.ok(migration, 'la migration 18 doit exister');
    assert.equal(migration!.name, 'feedback_legacy');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `feedback` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci/);
    assert.match(statements, /ALTER TABLE `feedback_comment` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci/);
    assert.match(statements, /'Général'/);
    assert.match(statements, /INSERT IGNORE INTO `feedback_tag_assignment`/);
    assert.match(statements, /LEFT JOIN `feedback_tag_assignment` a ON a.feedback_id = f.id/);
    assert.match(statements, /WHERE a.feedback_id IS NULL/);
  });
  it('définit la migration 19 (markdown_editor) : préférence utilisateur, brouillons et feature flip', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 19);

    assert.ok(migration, 'la migration 19 doit exister');
    assert.equal(migration!.name, 'markdown_editor');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ALTER TABLE `user`\s+ADD COLUMN `default_editor` varchar\(20\) NOT NULL DEFAULT 'wysiwyg'/);
    assert.match(statements, /ALTER TABLE `draft`\s+ADD COLUMN `editor` int\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /INSERT INTO `feature_flip`/);
    assert.match(statements, /'markdown-editor'/);
    assert.match(statements, /WHERE NOT EXISTS \(SELECT 1 FROM `feature_flip` WHERE `name` = 'markdown-editor'\)/);
  });

  it('définit la migration 20 (card_games) : table card_game à état JSON versionné et feature flip card-games désactivé', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 20);

    assert.ok(migration, 'la migration 20 doit exister');
    assert.equal(migration!.name, 'card_games');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /CREATE TABLE IF NOT EXISTS `card_game`/);
    assert.match(statements, /`campagne_id` int\(10\) UNSIGNED NOT NULL/);
    assert.match(statements, /`deck_type` enum\('32','54','tarot','custom'\) NOT NULL/);
    assert.match(statements, /`players_hand_enabled` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /`players_hand_public` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /`mj_hand_enabled` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /`mj_hand_public` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /`state` longtext NOT NULL/);
    assert.match(statements, /`version` int\(10\) UNSIGNED NOT NULL DEFAULT '1'/);
    assert.match(statements, /PRIMARY KEY \(`id`\)/);
    assert.match(statements, /UNIQUE KEY `UNIQ_CARD_GAME_CAMPAIGN` \(`campagne_id`\)/);
    assert.match(statements, /INSERT INTO `feature_flip`/);
    assert.match(statements, /'card-games'/);
    assert.match(statements, /WHERE NOT EXISTS \(SELECT 1 FROM `feature_flip` WHERE `name` = 'card-games'\)/);
  });

  it('définit la migration 21 (feedback_closed) et aligne le schéma fresh', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 21);

    assert.ok(migration, 'la migration 21 doit exister');
    assert.equal(migration!.name, 'feedback_closed');
    const statements = migration!.statements.join('\n');
    assert.match(
      statements,
      /ALTER TABLE `feedback`\s+MODIFY `status` enum\('nouveau','planifie','rejete','cloture'\) NOT NULL DEFAULT 'nouveau'/
    );

    const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const createSql = fs.readFileSync(path.join(rootDir, 'data', 'create.sql'), 'utf-8');
    const seedSql = fs.readFileSync(path.join(rootDir, 'data', 'seed.sql'), 'utf-8');
    assert.match(createSql, /`status` enum\('nouveau','planifie','rejete','cloture'\) NOT NULL DEFAULT 'nouveau'/);
    assert.match(seedSql, /\(21, NOW\(\)\)/);
  });

  it('définit la migration 22 (card_game_multiple_decks) sans perdre les reglages legacy', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 22);

    assert.ok(migration, 'la migration 22 doit exister');
    assert.equal(migration!.name, 'card_game_multiple_decks');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /DROP INDEX `UNIQ_CARD_GAME_CAMPAIGN`/);
    assert.match(statements, /ADD (UNIQUE )?INDEX `IDX_CARD_GAME_CAMPAIGN`/);
    assert.match(statements, /`hand_enabled` tinyint\(1\) NULL DEFAULT NULL/);
    assert.match(statements, /`is_private` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(statements, /`allowed_user_ids` longtext NULL/);
    assert.match(statements, /`discard_enabled` tinyint\(1\) NOT NULL DEFAULT '1'/);
  });

  it('aligne le schéma fresh data/create.sql et le seed data/seed.sql avec la migration 22', () => {
    const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const createSql = fs.readFileSync(path.join(rootDir, 'data', 'create.sql'), 'utf-8');
    const seedSql = fs.readFileSync(path.join(rootDir, 'data', 'seed.sql'), 'utf-8');

    assert.match(createSql, /CREATE TABLE `card_game`/);
    assert.match(createSql, /`hand_enabled` tinyint\(1\) NULL DEFAULT NULL/);
    assert.match(createSql, /`is_private` tinyint\(1\) NOT NULL DEFAULT '0'/);
    assert.match(createSql, /`allowed_user_ids` longtext NULL/);
    assert.match(createSql, /`discard_enabled` tinyint\(1\) NOT NULL DEFAULT '1'/);
    assert.match(createSql, /`state` longtext NOT NULL/);
    assert.match(createSql, /KEY `IDX_CARD_GAME_CAMPAIGN` \(`campagne_id`\)/);
    assert.doesNotMatch(createSql, /UNIQ_CARD_GAME_CAMPAIGN/);

    assert.match(seedSql, /'card-games'/);
    assert.match(seedSql, /\(20, NOW\(\)\)/);
    assert.match(seedSql, /\(22,\s*NOW\(\)\)/);
  });

  it('définit la migration 23 et aligne le schéma fresh pour les noms de decks', () => {
    const migration = loadMigrations().find((m: Migration) => m.id === 23);
    assert.ok(migration, 'la migration 23 doit exister');
    assert.equal(migration!.name, 'card_game_deck_names');
    const statements = migration!.statements.join('\n');
    assert.match(statements, /ADD COLUMN `name` varchar\(80\) NOT NULL DEFAULT ''/);
    assert.match(statements, /UPDATE `card_game` SET `name` = CONCAT\('Sans nom ', `id`\)/);

    const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const createSql = fs.readFileSync(path.join(rootDir, 'data', 'create.sql'), 'utf-8');
    const seedSql = fs.readFileSync(path.join(rootDir, 'data', 'seed.sql'), 'utf-8');
    assert.match(createSql, /`name` varchar\(80\) NOT NULL DEFAULT ''/);
    assert.match(seedSql, /\(23,\s*NOW\(\)\)/);
  });
});

describe('runMigrations', () => {
  let calls: RecordedCall[];
  let currentVersion: number | null;
  let failingSql: string | null;
  let db: MigrationDb;
  let migrations: Migration[];

  beforeEach(() => {
    calls = [];
    currentVersion = 10;
    failingSql = null;
    migrations = [
      { id: 10, name: 'deja_appliquee', statements: ['SELECT 10;'] },
      { id: 11, name: 'programmed_sheet', statements: ['SELECT 11a;', 'SELECT 11b;'] },
      { id: 12, name: 'suivante', statements: ['SELECT 12;'] },
    ];
    db = {
      query: async <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
        calls.push({ sql, params });
        if (sql.includes('MAX(id)')) {
          return [{ maxId: currentVersion }] as T[];
        }
        return [] as T[];
      },
      execute: async (sql: string, params: any[] = []): Promise<any> => {
        calls.push({ sql, params });
        if (failingSql !== null && sql.includes(failingSql)) {
          throw new Error('SQL error');
        }
        return {} as any;
      },
    };
  });

  it("n'applique rien quand la base est déjà à jour", async () => {
    currentVersion = 12;

    const applied = await runMigrations(db, migrations);

    assert.deepEqual(applied, []);
    assert.equal(calls.length, 1); // seul le SELECT MAX(id) a été exécuté
  });

  it('considère une table vide (maxId null) comme version 0 et applique toutes les migrations', async () => {
    currentVersion = null;

    const applied = await runMigrations(db, migrations);

    assert.deepEqual(applied.map((m) => m.id), [10, 11, 12]);
  });

  it("applique uniquement les migrations postérieures à la version courante, dans l'ordre, sans doublon", async () => {
    currentVersion = 10;

    const applied = await runMigrations(db, migrations);

    assert.deepEqual(applied.map((m) => m.id), [11, 12]);
  });

  it('exécute les instructions de chaque migration puis insère la ligne dans version', async () => {
    currentVersion = 10;

    await runMigrations(db, migrations);

    const execCalls = calls.filter((c) => c.sql !== 'SELECT MAX(id) AS maxId FROM `version`');
    assert.deepEqual(
      execCalls.map((c) => c.sql),
      [
        'SELECT 11a;', 'SELECT 11b;', 'INSERT INTO `version` (`id`, `install_date`) VALUES (?, NOW())',
        'SELECT 12;', 'INSERT INTO `version` (`id`, `install_date`) VALUES (?, NOW())',
      ]
    );
    assert.deepEqual(execCalls[2].params, [11]);
    assert.deepEqual(execCalls[4].params, [12]);
  });

  it("s'arrête à la première instruction en échec sans enregistrer la version ni continuer", async () => {
    currentVersion = 10;
    failingSql = 'SELECT 11b';

    await assert.rejects(() => runMigrations(db, migrations), /SQL error/);

    assert.ok(!calls.some((c) => /INSERT INTO `version`/.test(c.sql)));
    assert.ok(!calls.some((c) => c.sql === 'SELECT 12;'));
  });
});
