import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { TopicExportService, htmlToText } from './topic-export.service.js';
import { TopicExportData } from '../types/index.js';

const mockExportData: TopicExportData = {
  id: 101,
  title: 'Règles de la table',
  sectionTitle: 'Général & Règles',
  campaignTitle: 'La Malédiction de Strahd',
  campagneId: 1,
  posts: [
    {
      id: 1,
      topicId: 101,
      content: '<p>Bienvenue à tous dans cette <strong>campagne</strong> !</p>',
      createDate: '2026-09-01T10:00:00.000Z',
      editor: 1,
      user: { id: 1, username: 'admin', avatar: '', profil: 1, titre: 'MJ' },
      perso: null,
      isRead: true,
    },
    {
      id: 2,
      topicId: 101,
      content: '<p>Merci ! Je suis <em>très</em> content d\'être là.</p><p>À bientôt.</p>',
      createDate: '2026-09-01T11:00:00.000Z',
      editor: 1,
      user: { id: 2, username: 'testuser', avatar: '', profil: 0 },
      perso: { id: 5, userId: 2, name: 'Kaelen', concept: 'Mage', avatar: '' },
      isRead: true,
    },
  ],
};

describe('htmlToText', () => {
  it('devrait convertir du HTML simple en texte brut', () => {
    const result = htmlToText('<p>Bonjour <strong>monde</strong></p>');
    assert.equal(result, 'Bonjour monde');
  });

  it('devrait décoder les entités HTML', () => {
    const result = htmlToText('<p>Tom &amp; Jerry &lt;3</p>');
    assert.equal(result, 'Tom & Jerry <3');
  });

  it('devrait convertir les <br> en sauts de ligne', () => {
    const result = htmlToText('<p>Ligne 1<br>Ligne 2</p>');
    assert.ok(result.includes('Ligne 1'));
    assert.ok(result.includes('Ligne 2'));
    assert.ok(result.includes('\n'));
  });

  it('devrait convertir les fins de paragraphes en sauts de ligne', () => {
    const result = htmlToText('<p>Paragraphe 1</p><p>Paragraphe 2</p>');
    assert.ok(result.includes('Paragraphe 1'));
    assert.ok(result.includes('Paragraphe 2'));
    assert.ok(result.includes('\n'));
  });

  it('devrait gérer le contenu vide', () => {
    assert.equal(htmlToText(''), '');
    assert.equal(htmlToText('<p></p>'), '');
  });

  it('devrait préserver le texte des listes', () => {
    const result = htmlToText('<ul><li>Item 1</li><li>Item 2</li></ul>');
    assert.ok(result.includes('Item 1'));
    assert.ok(result.includes('Item 2'));
  });
});

describe('TopicExportService', () => {
  const service = new TopicExportService();

  describe('generatePdf', () => {
    it('devrait générer un Buffer PDF valide (magic bytes %PDF)', async () => {
      const buffer = await service.generatePdf(mockExportData);

      assert.ok(Buffer.isBuffer(buffer));
      assert.ok(buffer.length > 500, 'Le PDF devrait avoir une taille significative');
      // Un PDF commence toujours par %PDF-
      assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
    });

    it('devrait générer un PDF pour un sujet sans message', async () => {
      const emptyData: TopicExportData = { ...mockExportData, posts: [] };
      const buffer = await service.generatePdf(emptyData);

      assert.ok(Buffer.isBuffer(buffer));
      assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
    });
  });

  describe('generateEpub', () => {
    it('devrait générer un Buffer EPUB valide (archive ZIP)', async () => {
      const buffer = await service.generateEpub(mockExportData);

      assert.ok(Buffer.isBuffer(buffer));
      assert.ok(buffer.length > 200);
      // Une archive ZIP commence par PK\x03\x04
      assert.equal(buffer.subarray(0, 2).toString('latin1'), 'PK');
    });

    it('devrait contenir le fichier mimetype avec le bon content-type', async () => {
      const buffer = await service.generateEpub(mockExportData);
      const zip = await JSZip.loadAsync(buffer);

      const mimetype = zip.file('mimetype');
      assert.ok(mimetype, 'Le fichier mimetype doit exister');
      const content = await mimetype.async('string');
      assert.equal(content, 'application/epub+zip');
    });

    it('devrait contenir le container.xml', async () => {
      const buffer = await service.generateEpub(mockExportData);
      const zip = await JSZip.loadAsync(buffer);

      const container = zip.file('META-INF/container.xml');
      assert.ok(container, 'Le fichier container.xml doit exister');
      const content = await container.async('string');
      assert.ok(content.includes('application/oebps-package+xml'));
    });

    it('devrait contenir le fichier content.opf avec le titre du sujet', async () => {
      const buffer = await service.generateEpub(mockExportData);
      const zip = await JSZip.loadAsync(buffer);

      const opf = zip.file('OEBPS/content.opf');
      assert.ok(opf, 'Le fichier content.opf doit exister');
      const content = await opf.async('string');
      assert.ok(content.includes('Règles de la table'), 'Le titre du sujet doit être dans le OPF');
      assert.ok(content.includes('La Malédiction de Strahd'), 'Le titre de la campagne doit être dans le OPF');
    });

    it('devrait contenir un fichier XHTML avec le contenu des messages', async () => {
      const buffer = await service.generateEpub(mockExportData);
      const zip = await JSZip.loadAsync(buffer);

      const chapter = zip.file('OEBPS/content.xhtml');
      assert.ok(chapter, 'Le fichier content.xhtml doit exister');
      const content = await chapter.async('string');

      // Le contenu HTML des posts doit être présent
      assert.ok(content.includes('Bienvenue à tous'), 'Le contenu du post 1 doit être présent');
      assert.ok(content.includes('Kaelen'), 'Le nom du personnage doit être présent');
      assert.ok(content.includes('admin'), 'Le nom du user doit être présent');
      assert.ok(content.includes('Règles de la table'), 'Le titre doit être présent');
    });

    it('devrait contenir un fichier nav.xhtml pour la navigation EPUB3', async () => {
      const buffer = await service.generateEpub(mockExportData);
      const zip = await JSZip.loadAsync(buffer);

      const nav = zip.file('OEBPS/nav.xhtml');
      assert.ok(nav, 'Le fichier nav.xhtml doit exister');
    });

    it('devrait échapper les caractères XML spéciaux dans le titre', async () => {
      const dataWithSpecialChars: TopicExportData = {
        ...mockExportData,
        title: 'Tom & Jerry <Test> "Quote"',
      };
      const buffer = await service.generateEpub(dataWithSpecialChars);
      const zip = await JSZip.loadAsync(buffer);

      const opf = zip.file('OEBPS/content.opf');
      assert.ok(opf);
      const content = await opf.async('string');
      // Les & doivent être échappés en &amp; dans le XML
      assert.ok(content.includes('&amp;'), 'Les esperluettes doivent être échappées');
      assert.ok(!content.includes('Tom & Jerry'), 'Ne doit pas contenir de & non échappé');
    });
  });
});
