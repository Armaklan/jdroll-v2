import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const testWindow = dom.window as unknown as Window & typeof globalThis;
Object.assign(globalThis, {
  window: testWindow,
  document: testWindow.document,
  Node: testWindow.Node,
  NodeFilter: testWindow.NodeFilter,
  HTMLElement: testWindow.HTMLElement,
  HTMLIFrameElement: testWindow.HTMLIFrameElement,
  DOMParser: testWindow.DOMParser,
});

const { tiptapHtmlToStorageHtml } = await import('./tiptap-html.js');
const { parseMessageContent } = await import('./bbcode-parser.js');

describe('Stockage HTML canonique Tiptap', () => {
  it('enregistre les styles en HTML et restaure les BBCode métier sans convertir le HTML en Markdown', () => {
    const storage = tiptapHtmlToStorageHtml(
      '<h1>Rencontre</h1>' +
      '<p><strong>gras</strong> <span class="dialogue">Bonjour</span> <span class="rp3">trois</span></p>' +
      '<div class="private-box tiptap-private-box" data-target="MJ"><div class="private-content"><p>Secret <strong>gras</strong></p></div></div>' +
      '<div class="hide-box tiptap-hide-box" data-title="Indice"><div class="hide-content"><p>texte caché</p></div></div>' +
      '<p><span data-pnj="4" class="pnj-link">Gandalf</span> <span data-carte="12" class="carte-link">Taverne</span></p>' +
      '<p><img src="https://example.com/taverne.png" alt="Taverne" style="width: 150px; height: auto;"></p>'
    );

    assert.match(storage, /<h1>Rencontre<\/h1>/);
    assert.match(storage, /<strong>gras<\/strong>/);
    assert.match(storage, /<span class="dialogue">Bonjour<\/span>/);
    assert.match(storage, /<span class="rp3">trois<\/span>/);
    assert.match(storage, /\[private=MJ\]<p>Secret <strong>gras<\/strong><\/p>\[\/private\]/);
    assert.match(storage, /\[hide=Indice\]<p>texte caché<\/p>\[\/hide\]/);
    assert.match(storage, /\[pnj=4\]Gandalf\[\/pnj\]/);
    assert.match(storage, /\[carte=12\]Taverne\[\/carte\]/);
    assert.match(storage, /<img[^>]+src="https:\/\/example.com\/taverne.png"/);
    assert.doesNotMatch(storage, /\*\*gras\*\*|!!Bonjour!!|§§§trois§§§/);
    assert.doesNotMatch(storage, /data-target|data-carte|data-pnj|tiptap-private-box|tiptap-hide-box/);

    const rendered = parseMessageContent(storage, {
      currentUser: { id: 1, username: 'MJ' },
      authorUserId: 1,
      campaignId: 7,
      parseDice: false,
    });
    assert.match(rendered, /private-box/);
    assert.match(rendered, /data-target="MJ"/);
    assert.match(rendered, /hide-box/);
    assert.match(rendered, /data-pnj="4"/);
    assert.match(rendered, /data-carte="12"/);
    assert.match(rendered, /\/campaigns\/7\/cartes\/12/);
  });

  it('assainit le HTML avant stockage sans retirer les formats autorisés', () => {
    const storage = tiptapHtmlToStorageHtml(
      '<p onclick="alert(1)"><strong>gras</strong><img src="x" onerror="alert(1)"><script>alert(1)</script></p>'
    );

    assert.match(storage, /<strong>gras<\/strong>/);
    assert.doesNotMatch(storage, /onclick|onerror|<script|alert\(1\)/i);
  });
});
