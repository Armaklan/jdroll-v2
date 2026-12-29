import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const testWindow = dom.window as unknown as Window & typeof globalThis;
Object.assign(globalThis, {
  window: testWindow,
  document: testWindow.document,
  Node: testWindow.Node,
  Element: testWindow.Element,
  HTMLElement: testWindow.HTMLElement,
  DOMParser: testWindow.DOMParser,
  getComputedStyle: testWindow.getComputedStyle,
});

const { getSchema } = await import('@tiptap/core');
const { DOMParser: ProseMirrorDOMParser } = await import('@tiptap/pm/model');
const { createTiptapExtensions } = await import('./tiptap-extensions.js');

function parseHtml(html: string) {
  const schema = getSchema(createTiptapExtensions('Test'));
  const parsed = new JSDOM(`<!doctype html><html><body>${html}</body></html>`);
  return ProseMirrorDOMParser.fromSchema(schema).parse(parsed.window.document.body);
}

describe('Schéma Tiptap des balises métier', () => {
  it('rouvre les liens PNJ et carte comme nœuds métier et non comme simples liens', () => {
    const document = parseHtml(
      '<p><a href="#" data-pnj="4" class="pnj-link"><span>Gandalf</span></a> ' +
      '<a href="/cartes/12" data-carte="12" class="carte-link"><span>Taverne</span></a></p>'
    );
    const paragraph = document.firstChild;
    assert.ok(paragraph);
    const json = paragraph.toJSON();

    assert.equal(json.content?.[0].type, 'pnj', JSON.stringify(json, null, 2));
    assert.equal(json.content?.[0].attrs?.target, '4');
    assert.equal(json.content?.[0].content?.[0].text, 'Gandalf');
    assert.equal(json.content?.[2].type, 'carte', JSON.stringify(json, null, 2));
    assert.equal(json.content?.[2].attrs?.target, '12');
    assert.equal(json.content?.[2].content?.[0].text, 'Taverne');
  });

  it('rouvre les zones privées et masquées avec leur contenu éditable', () => {
    const document = parseHtml(
      '<div class="private-box" data-target="MJ"><div>En-tête</div><div class="private-content"><p>Secret <strong>gras</strong></p></div></div>' +
      '<details class="hide-box" data-title="Indice"><summary>Indice</summary><div class="hide-content"><p>Texte caché</p></div></details>'
    );
    const json = document.toJSON();

    assert.equal(json.content?.[0].type, 'private', JSON.stringify(json, null, 2));
    assert.equal(json.content?.[0].attrs?.target, 'MJ');
    assert.equal(json.content?.[0].content?.[0].type, 'paragraph');
    assert.equal(json.content?.[1].type, 'hide', JSON.stringify(json, null, 2));
    assert.equal(json.content?.[1].attrs?.title, 'Indice');
    assert.equal(json.content?.[1].content?.[0].type, 'paragraph');
  });
});
