import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasFeedbackHtmlContent, sanitizeFeedbackHtml } from './feedback-html.service.js';

describe('feedback HTML service', () => {
  it('conserve le HTML riche utile (titres, gras, tableaux, images et liens sûrs)', () => {
    const input = '<h2>Titre</h2><p class="intro">Texte <strong>gras</strong> et <em>italique</em></p>' +
      '<table><tbody><tr><td style="text-align: center">Cellule</td></tr></tbody></table>' +
      '<img src="/files/image.png" alt="Image" onerror="alert(1)">' +
      '<a href="https://example.com" target="_blank">Lien</a>';

    const result = sanitizeFeedbackHtml(input);

    assert.match(result, /<h2>Titre<\/h2>/);
    assert.match(result, /<strong>gras<\/strong>/);
    assert.match(result, /<em>italique<\/em>/);
    assert.match(result, /<table>/);
    assert.match(result, /text-align:center/);
    assert.match(result, /src="\/files\/image.png"/);
    assert.match(result, /alt="Image"/);
    assert.match(result, /href="https:\/\/example.com"/);
    assert.doesNotMatch(result, /onerror/);
    assert.match(result, /rel="noopener noreferrer"/);
  });

  it('supprime les scripts, contenus dangereux, attributs événementiels et URL javascript', () => {
    const input = '<p onclick="alert(1)">Bonjour</p><script>alert(2)</script>' +
      '<iframe src="https://evil.example"></iframe>' +
      '<a href="javascript:alert(3)">mauvais lien</a><img src="javascript:alert(4)">';

    const result = sanitizeFeedbackHtml(input);

    assert.match(result, /Bonjour/);
    assert.doesNotMatch(result, /script|iframe|onclick|javascript:/i);
    assert.doesNotMatch(result, /alert\([234]\)/);
  });

  it('filtre les URL dangereuses dans les srcset tout en conservant les sources sûres', () => {
    const result = sanitizeFeedbackHtml(
      '<img src="/files/safe.png" srcset="javascript:alert(5) 1x, /files/safe.png 2x">'
    );

    assert.doesNotMatch(result, /javascript:|alert\(/i);
    assert.match(result, /src="\/files\/safe.png"/);
    assert.match(result, /srcset="\/files\/safe.png 2x"/);
  });

  it('reconnaît un contenu vide même lorsqu’il contient des balises', () => {
    assert.equal(hasFeedbackHtmlContent('<p><br></p>'), false);
    assert.equal(hasFeedbackHtmlContent('<p>&nbsp;</p>'), false);
    assert.equal(hasFeedbackHtmlContent('<script>alert(1)</script>'), false);
    assert.equal(hasFeedbackHtmlContent('<p>Un vrai texte</p>'), true);
    assert.equal(hasFeedbackHtmlContent('<img src="/files/image.png" alt="">'), true);
  });
});
