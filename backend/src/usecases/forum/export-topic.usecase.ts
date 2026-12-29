import { forumQueries, ForumQueries } from '../../queries/forum.queries.js';
import { topicExportService, TopicExportService } from '../../services/topic-export.service.js';
import { ValidationError } from '../../errors/domain.errors.js';

export type ExportFormat = 'pdf' | 'epub';

export interface ExportTopicInput {
  topicId: number;
  userId?: number;
  userProfil?: number;
  format: ExportFormat;
}

export interface ExportTopicOutput {
  buffer: Buffer;
  filename: string;
  contentType: string;
}

const CONTENT_TYPES: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
};

/**
 * Slugifie un titre pour l'utiliser dans un nom de fichier.
 * Conserve uniquement les caractères alphanumériques, tirets et underscores.
 */
function slugifyFilename(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Supprimer les diacritiques
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // Remplacer les séquences non alphanumériques par des tirets
    .replace(/^-+|-+$/g, '') // Supprimer les tirets en début/fin
    .substring(0, 60); // Limiter la longueur

  return slug || 'sujet';
}

export class ExportTopicUseCase {
  constructor(
    private readonly forumQueryService: ForumQueries = forumQueries,
    private readonly exportService: TopicExportService = topicExportService
  ) {}

  async execute(input: ExportTopicInput): Promise<ExportTopicOutput> {
    if (input.format !== 'pdf' && input.format !== 'epub') {
      throw new ValidationError(`Format d'export invalide : "${input.format}". Formats acceptés : pdf, epub`);
    }

    // Récupérer le sujet avec tous ses messages (avec contrôle d'accès)
    const topicData = await this.forumQueryService.getTopicForExport(
      input.topicId,
      input.userId,
      input.userProfil
    );

    // Générer le fichier dans le format demandé
    const buffer =
      input.format === 'pdf'
        ? await this.exportService.generatePdf(topicData)
        : await this.exportService.generateEpub(topicData);

    const filename = `${slugifyFilename(topicData.title)}-topic-${topicData.id}.${input.format}`;

    return {
      buffer,
      filename,
      contentType: CONTENT_TYPES[input.format],
    };
  }
}

export const exportTopicUseCase = new ExportTopicUseCase();
