import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config/env.js';
import { closePools } from './db/mysql.js';
import { espritJdrSource, jdrollTarget } from './repositories/index.js';
import { HttpImageDownloader } from './files/image-downloader.js';
import { MigrateCampaignUseCase } from './usecases/migrate-campaign.usecase.js';
import { MigrationReport } from './types.js';
import { parseCampaignIdsFromCsv } from './utils/csv.js';

/** Fichier CSV des campagnes à migrer en batch (colonne id_espritjdr). */
const CSV_FILE_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'campaigns.csv');

function parseCampaignId(argv: string[]): number | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--campaign-id=')) {
      return Number(arg.slice('--campaign-id='.length));
    }
    if (arg === '--campaign-id' && i + 1 < argv.length) {
      return Number(argv[i + 1]);
    }
  }
  return null;
}

function parseForce(argv: string[]): boolean {
  return argv.includes('--force');
}

function parseNoImages(argv: string[]): boolean {
  return argv.includes('--noimg');
}

function parseFicheId(argv: string[]): number | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--fiche-id=')) {
      return Number(arg.slice('--fiche-id='.length));
    }
    if (arg === '--fiche-id' && i + 1 < argv.length) {
      return Number(argv[i + 1]);
    }
  }
  return null;
}

function printUsage(): void {
  console.error('Usage : npm run migrate -- --campaign-id <id de la campagne espritjdr> [--fiche-id <id generateur_fiche>] [--force] [--noimg]');
  console.error('   ou : npm run migrate -- --from-file [--fiche-id <id generateur_fiche>] [--force] [--noimg]');
  console.error(`  --from-file : migre toutes les campagnes dont les ids sont listés dans ${CSV_FILE_PATH} (colonne id_espritjdr)`);
  console.error('  --fiche-id : convertit la fiche du générateur espritjdr en fiche codée jdroll et l\'applique à la campagne migrée');
  console.error('  --force : supprime la campagne jdroll déjà migrée puis la réimporte intégralement');
  console.error('  --noimg : ne télécharge pas les images, les liens d\'origine sont conservés');
}

function printReport(report: MigrationReport): void {
  console.log('Migration terminée.');
  console.log(`  Campagne jdroll : ${report.targetCampaignId}`);
  console.log(`  MJ de la campagne : ${report.mjUserId}` +
    (report.mjUserId !== report.ownerUserId ? ` (réattribué, utilisateur technique : ${report.ownerUserId})` : ' (utilisateur technique)'));
  console.log(`  Sections : ${report.sections}`);
  console.log(`  Topics : ${report.topics}`);
  console.log(`  PNJ migrés : ${report.pnjs}`);
  console.log(`  Images téléchargées : ${report.images}`);
  console.log(`  Posts migrés : ${report.posts}`);
  console.log(`  Jets de dés migrés (dicer) : ${report.diceRolls}`);
  console.log(`  Posts de jet de dés : ${report.dicePosts}`);
  console.log(`  HJ migrés (dans les posts) : ${report.hjPosts}`);
  console.log(`  Posts déjà migrés (ignorés) : ${report.skippedPosts}`);
  console.log(`  Utilisateurs rattachés (participants + persos) : ${report.participants}`);
  console.log(`  MJ assistants rattachés : ${report.assistants}`);
  if (report.sheet) {
    console.log(`  Fiche du générateur convertie (${report.sheet.ficheNom}) : ${report.sheet.fields} champs`);
    const unsupported = Object.entries(report.sheet.unsupported);
    if (unsupported.length > 0) {
      console.log(`  Fonctionnalités sans équivalent jdroll : ${unsupported.map(([k, n]) => `${k} (${n})`).join(', ')}`);
      console.log('  Détail : migration/FONCTIONNALITES_NON_MIGREES.md');
    }
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const campaignId = parseCampaignId(argv);
  const fromFile = argv.includes('--from-file');

  if (fromFile && campaignId !== null) {
    console.error('Erreur : --campaign-id et --from-file sont mutuellement exclusifs.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  let campaignIds: number[];

  if (fromFile) {
    let content: string;
    try {
      content = await readFile(CSV_FILE_PATH, 'utf-8');
    } catch {
      console.error(`Erreur : impossible de lire le fichier "${CSV_FILE_PATH}".`);
      process.exitCode = 1;
      return;
    }

    try {
      campaignIds = parseCampaignIdsFromCsv(content);
    } catch (error) {
      console.error(`Erreur dans le fichier CSV : ${(error as Error).message}`);
      process.exitCode = 1;
      return;
    }

    console.log(`${campaignIds.length} campagne(s) à migrer depuis ${CSV_FILE_PATH} : ${campaignIds.join(', ')}`);
  } else {
    if (campaignId === null || !Number.isInteger(campaignId) || campaignId <= 0) {
      printUsage();
      process.exitCode = 1;
      return;
    }
    campaignIds = [campaignId];
  }

  const useCase = new MigrateCampaignUseCase(espritJdrSource, jdrollTarget, {
    userName: config.migrationUser.name,
    userMail: config.migrationUser.mail,
    force: parseForce(argv),
    noImages: parseNoImages(argv),
    ficheId: parseFicheId(argv),
  }, new HttpImageDownloader());

  let failureCount = 0;

  try {
    for (const id of campaignIds) {
      console.log(`\n=== Migration de la campagne espritjdr ${id} vers jdroll (${config.jdrollDatabase})... ===`);
      try {
        const report = await useCase.execute(id);
        printReport(report);
      } catch (error) {
        failureCount += 1;
        console.error(`Échec de la migration de la campagne ${id} : ${(error as Error).message}`);
      }
    }
  } finally {
    await closePools();
  }

  if (failureCount > 0) {
    console.error(`\n${failureCount} migration(s) sur ${campaignIds.length} ont échoué.`);
    process.exitCode = 1;
  } else {
    console.log(`\n${campaignIds.length} migration(s) terminée(s) avec succès.`);
  }
}

void main();
