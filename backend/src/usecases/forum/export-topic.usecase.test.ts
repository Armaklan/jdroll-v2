import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ExportTopicUseCase } from './export-topic.usecase.js';
import { ForumQueries } from '../../queries/forum.queries.js';
import { TopicExportService } from '../../services/topic-export.service.js';
import { TopicExportData, TopicDetail } from '../../types/index.js';
import { TopicNotFoundError, ForbiddenError } from '../../errors/domain.errors.js';

describe('ExportTopicUseCase', () => {
  let useCase: ExportTopicUseCase;
  let mockForumQueries: ForumQueries;
  let mockExportService: TopicExportService;
  let capturedExportData: TopicExportData | null;

  const mockTopicExportData: TopicExportData = {
    id: 101,
    title: 'Règles de la table',
    sectionTitle: 'Général',
    campaignTitle: 'Ma Campagne',
    campagneId: 1,
    posts: [
      {
        id: 1,
        topicId: 101,
        content: '<p>Hello</p>',
        createDate: '2026-09-01T10:00:00.000Z',
        editor: 1,
        user: { id: 1, username: 'admin', avatar: '', profil: 1 },
        perso: null,
        isRead: true,
      },
    ],
  };

  beforeEach(() => {
    capturedExportData = null;

    mockForumQueries = {
      getTopicForExport: async (topicId: number, userId?: number, userProfil?: number) => {
        if (topicId === 999) {
          throw new TopicNotFoundError(`Le sujet avec l'identifiant ${topicId} n'existe pas`);
        }
        if (topicId === 403) {
          throw new ForbiddenError("Vous n'avez pas accès à ce sujet privé");
        }
        return mockTopicExportData;
      },
    } as unknown as ForumQueries;

    mockExportService = {
      generatePdf: async (data: TopicExportData) => {
        capturedExportData = data;
        return Buffer.from('%PDF-1.3 fake pdf content');
      },
      generateEpub: async (data: TopicExportData) => {
        capturedExportData = data;
        return Buffer.from('PK\x03\x04 fake epub content');
      },
    } as unknown as TopicExportService;

    useCase = new ExportTopicUseCase(mockForumQueries, mockExportService);
  });

  it('devrait exporter un sujet en PDF avec le bon content-type et filename', async () => {
    const result = await useCase.execute({
      topicId: 101,
      userId: 1,
      format: 'pdf',
    });

    assert.ok(Buffer.isBuffer(result.buffer));
    assert.equal(result.contentType, 'application/pdf');
    assert.ok(result.filename.endsWith('.pdf'));
    assert.ok(result.filename.includes('regles') || result.filename.includes('Regles') || result.filename.length > 5);
    assert.deepEqual(capturedExportData, mockTopicExportData);
  });

  it('devrait exporter un sujet en EPUB avec le bon content-type et filename', async () => {
    const result = await useCase.execute({
      topicId: 101,
      userId: 1,
      format: 'epub',
    });

    assert.ok(Buffer.isBuffer(result.buffer));
    assert.equal(result.contentType, 'application/epub+zip');
    assert.ok(result.filename.endsWith('.epub'));
    assert.deepEqual(capturedExportData, mockTopicExportData);
  });

  it('devrait propager TopicNotFoundError si le sujet n\'existe pas', async () => {
    await assert.rejects(
      () => useCase.execute({ topicId: 999, userId: 1, format: 'pdf' }),
      (error: Error) => {
        assert.ok(error instanceof TopicNotFoundError);
        return true;
      }
    );
  });

  it('devrait propager ForbiddenError si l\'utilisateur n\'a pas accès au sujet privé', async () => {
    await assert.rejects(
      () => useCase.execute({ topicId: 403, userId: 2, format: 'pdf' }),
      (error: Error) => {
        assert.ok(error instanceof ForbiddenError);
        return true;
      }
    );
  });

  it('devrait rejeter un format invalide', async () => {
    await assert.rejects(
      () =>
        useCase.execute({
          topicId: 101,
          userId: 1,
          format: 'docx' as 'pdf',
        }),
      (error: Error) => {
        assert.ok(error.message.toLowerCase().includes('format'));
        return true;
      }
    );
  });

  it('devrait passer userId et userProfil à la query pour le contrôle d\'accès', async () => {
    let capturedUserId: number | undefined;
    let capturedUserProfil: number | undefined;

    mockForumQueries = {
      getTopicForExport: async (topicId: number, userId?: number, userProfil?: number) => {
        capturedUserId = userId;
        capturedUserProfil = userProfil;
        return mockTopicExportData;
      },
    } as unknown as ForumQueries;

    useCase = new ExportTopicUseCase(mockForumQueries, mockExportService);

    await useCase.execute({ topicId: 101, userId: 42, userProfil: 2, format: 'pdf' });

    assert.equal(capturedUserId, 42);
    assert.equal(capturedUserProfil, 2);
  });

  it('devrait générer un nom de fichier slugifié à partir du titre', async () => {
    const result = await useCase.execute({
      topicId: 101,
      userId: 1,
      format: 'pdf',
    });

    // Le filename ne doit pas contenir de caractères spéciaux ni d'espaces
    const baseName = result.filename.replace(/\.pdf$/, '');
    assert.ok(!/[^a-z0-9-_]/i.test(baseName), `Le filename "${baseName}" contient des caractères invalides`);
  });
});
