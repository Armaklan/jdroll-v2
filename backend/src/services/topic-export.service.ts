import PDFDocument from 'pdfkit';
import JSZip from 'jszip';
import { decode } from 'he';
import sanitizeHtml from 'sanitize-html';
import { TopicExportData, ForumPost } from '../types/index.js';

/**
 * Convertit du HTML en texte brut pour l'export PDF.
 * Préserve les sauts de ligne (br, p, div, li...) et décode les entités HTML.
 */
export function htmlToText(html: string): string {
  if (!html) return '';

  let text = html;

  // Convertir les balises de saut de ligne en \n
  text = text.replace(/<br\s*\/?>/gi, '\n');
  // Fins de blocs -> saut de ligne
  text = text.replace(/<\/(?:p|div|li|tr|table|ul|ol|blockquote|h[1-6]|pre|section|article|header|footer)>/gi, '\n');
  // Début de item de liste -> puce
  text = text.replace(/<li[^>]*>/gi, '- ');
  // Lignes horizontales
  text = text.replace(/<hr\s*\/?>/gi, '\n---\n');

  // Supprimer toutes les balises restantes
  text = text.replace(/<[^>]*>/g, '');

  // Décoder les entités HTML (&amp;, &lt;, &nbsp;, etc.)
  text = decode(text);

  // Nettoyer : supprimer les espaces insécables résiduels, normaliser les sauts de ligne
  text = text.replace(/ /g, ' ');
  text = text.replace(/[ \t]+\n/g, '\n');
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

/**
 * Échappe les caractères spéciaux XML pour inclusion dans du XHTML/OPF.
 */
function escapeXml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Assainit le HTML d'un post pour inclusion dans un fichier XHTML EPUB.
 */
function sanitizePostHtmlForEpub(html: string): string {
  return sanitizeHtml(html || '', {
    allowedTags: [
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'div', 'hr', 'li', 'ol', 'p', 'pre', 'ul',
      'a', 'abbr', 'b', 'br', 'cite', 'code', 'em', 'i', 'mark', 'q', 's', 'small', 'span',
      'strike', 'strong', 'sub', 'sup', 'u', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr',
      'img', 'details', 'summary', 'font',
    ],
    allowedAttributes: {
      '*': ['class', 'style', 'title', 'align'],
      a: ['href', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      font: ['size', 'color', 'face'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
      ol: ['start', 'type'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
    },
    allowProtocolRelative: false,
  }).trim();
}

/**
 * Formate la date d'un post pour l'affichage dans les exports.
 */
function formatPostDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Retourne le nom d'auteur à afficher pour un post (personnage ou utilisateur).
 */
function getPostAuthorName(post: ForumPost): string {
  if (post.perso?.name) {
    return `${post.perso.name} (${post.user.username})`;
  }
  return post.user.username;
}

export class TopicExportService {
  /**
   * Génère un document PDF du sujet avec tous ses messages.
   */
  async generatePdf(data: TopicExportData): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 50, bottom: 50, left: 50, right: 50 },
        info: {
          Title: data.title,
          Author: 'JdRoll',
          Subject: `${data.campaignTitle} - ${data.sectionTitle}`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // En-tête du document
      doc.fontSize(20).font('Helvetica-Bold').text(data.title, { align: 'center' });
      doc.moveDown(0.5);
      doc
        .fontSize(11)
        .font('Helvetica')
        .fillColor('#555555')
        .text(`${data.campaignTitle} — ${data.sectionTitle}`, { align: 'center' });
      doc
        .fontSize(9)
        .text(`Export généré le ${formatPostDate(new Date().toISOString())} — ${data.posts.length} message${data.posts.length > 1 ? 's' : ''}`, {
          align: 'center',
        });
      doc.moveDown(1);
      doc
        .moveTo(doc.page.margins.left, doc.y)
        .lineTo(doc.page.width - doc.page.margins.right, doc.y)
        .strokeColor('#cccccc')
        .stroke();
      doc.moveDown(1);

      if (data.posts.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(11).fillColor('#888888').text('Aucun message dans ce sujet.', { align: 'center' });
      }

      // Chaque message
      data.posts.forEach((post, index) => {
        // Saut de page si nécessaire (géré automatiquement par pdfkit, mais on ajoute de l'espace)
        if (index > 0) {
          doc.moveDown(0.8);
        }

        // En-tête du message : auteur + date
        const authorName = getPostAuthorName(post);
        doc
          .font('Helvetica-Bold')
          .fontSize(11)
          .fillColor('#1a1a2e')
          .text(authorName, { continued: true })
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#888888')
          .text(`  —  ${formatPostDate(post.createDate)}`);

        doc.moveDown(0.3);

        // Contenu du message (HTML converti en texte)
        const content = htmlToText(post.content);
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#333333')
          .text(content || '(message vide)', {
            align: 'left',
            lineGap: 2,
          });

        // Séparateur entre les messages
        if (index < data.posts.length - 1) {
          doc.moveDown(0.5);
          const separatorY = doc.y;
          doc
            .moveTo(doc.page.margins.left + 40, separatorY)
            .lineTo(doc.page.width - doc.page.margins.right - 40, separatorY)
            .strokeColor('#e0e0e0')
            .stroke();
          doc.moveDown(0.5);
        }
      });

      doc.end();
    });
  }

  /**
   * Génère un fichier EPUB 3 du sujet avec tous ses messages.
   */
  async generateEpub(data: TopicExportData): Promise<Buffer> {
    const zip = new JSZip();

    // Le fichier mimetype doit être le premier dans l'archive (spécification EPUB)
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

    // META-INF/container.xml
    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
    );

    const escapedTitle = escapeXml(data.title);
    const escapedCampaign = escapeXml(data.campaignTitle);
    const bookId = `jdroll-topic-${data.id}`;

    // OEBPS/content.opf (EPUB 3)
    zip.file(
      'OEBPS/content.opf',
      `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="fr">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">${bookId}</dc:identifier>
    <dc:title>${escapedTitle}</dc:title>
    <dc:language>fr</dc:language>
    <dc:creator>JdRoll</dc:creator>
    <dc:publisher>JdRoll</dc:publisher>
    <dc:description>${escapedCampaign} — ${escapeXml(data.sectionTitle)}</dc:description>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="content" href="content.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="content"/>
  </spine>
</package>`
    );

    // OEBPS/nav.xhtml
    zip.file(
      'OEBPS/nav.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="fr" lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${escapedTitle}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table des matières</h1>
    <ol>
      <li><a href="content.xhtml">${escapedTitle}</a></li>
    </ol>
  </nav>
</body>
</html>`
    );

    // OEBPS/style.css
    zip.file(
      'OEBPS/style.css',
      `body {
  font-family: serif;
  line-height: 1.6;
  margin: 5%;
  color: #333;
}
h1.book-title {
  text-align: center;
  font-size: 1.6em;
  margin-bottom: 0.2em;
}
p.book-subtitle {
  text-align: center;
  color: #666;
  font-size: 0.9em;
  margin-bottom: 2em;
}
.post {
  margin-bottom: 2em;
  padding-bottom: 1em;
  border-bottom: 1px solid #e0e0e0;
}
.post-header {
  margin-bottom: 0.5em;
}
.post-author {
  font-weight: bold;
  color: #1a1a2e;
}
.post-date {
  color: #888;
  font-size: 0.85em;
}
.post-content {
  text-align: left;
}
.post-content img {
  max-width: 100%;
  height: auto;
}
blockquote {
  margin: 0.5em 1em;
  padding-left: 1em;
  border-left: 3px solid #ccc;
  color: #555;
}
`
    );

    // OEBPS/content.xhtml — le contenu principal avec tous les messages
    const postsHtml = data.posts
      .map((post) => {
        const authorName = escapeXml(getPostAuthorName(post));
        const date = escapeXml(formatPostDate(post.createDate));
        const content = sanitizePostHtmlForEpub(post.content);
        return `    <div class="post">
      <div class="post-header">
        <span class="post-author">${authorName}</span>
        <span class="post-date"> — ${date}</span>
      </div>
      <div class="post-content">${content || '<p>(message vide)</p>'}</div>
    </div>`;
      })
      .join('\n');

    zip.file(
      'OEBPS/content.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="fr" lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${escapedTitle}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1 class="book-title">${escapedTitle}</h1>
  <p class="book-subtitle">${escapedCampaign} — ${escapeXml(data.sectionTitle)}</p>
${postsHtml || '    <p><em>Aucun message dans ce sujet.</em></p>'}
</body>
</html>`
    );

    // Générer l'archive ZIP
    return zip.generateAsync({
      type: 'nodebuffer',
      mimeType: 'application/epub+zip',
      compression: 'DEFLATE',
    });
  }
}

export const topicExportService = new TopicExportService();
