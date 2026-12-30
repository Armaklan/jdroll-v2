import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderCardSvg, escapeXml } from './card-image-svg.js';

describe('escapeXml', () => {
  it('échappe les caractères XML dangereux', () => {
    assert.equal(escapeXml('<a&"b\'s">'), '&lt;a&amp;&quot;b&apos;s&quot;&gt;');
    assert.equal(escapeXml('simple'), 'simple');
  });
});

describe('renderCardSvg', () => {
  it('génère un SVG de carte de enseigne avec rang, enseigne et couleur', () => {
    const svg = renderCardSvg('hearts-ace');
    assert.ok(svg);
    assert.match(svg, /^<svg /);
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-label="As de Cœur"/);
    assert.match(svg, /data-card-id="hearts-ace"/);
    assert.match(svg, /♥/);
    assert.match(svg, />A</);
    assert.match(svg, /#dc2626/, 'cœur rendu en rouge');

    const spades = renderCardSvg('spades-king');
    assert.ok(spades);
    assert.match(spades, /♠/);
    assert.match(spades, />R</);
    assert.match(spades, /#1e293b/, 'pique rendu en noir');
    assert.match(spades, /aria-label="Roi de Pique"/);
  });

  it('rend les cavaliers et les rangs numériques', () => {
    const knight = renderCardSvg('hearts-knight');
    assert.ok(knight);
    assert.match(knight, /aria-label="Cavalier de Cœur"/);
    assert.match(knight, />C</);

    const ten = renderCardSvg('diamonds-10');
    assert.ok(ten);
    assert.match(ten, />10</);
    assert.match(ten, /♦/);
    assert.match(ten, /aria-label="10 de Carreau"/);
  });

  it('rend les jokers rouge et noir', () => {
    const red = renderCardSvg('joker-red');
    assert.ok(red);
    assert.match(red, /JOKER/);
    assert.match(red, /aria-label="Joker rouge"/);
    assert.match(red, /#dc2626/);

    const black = renderCardSvg('joker-black');
    assert.ok(black);
    assert.match(black, /aria-label="Joker noir"/);
    assert.match(black, /#1e293b/);
  });

  it('rend les atouts 1..21 et l Excuse', () => {
    const atout1 = renderCardSvg('atout-1');
    assert.ok(atout1);
    assert.match(atout1, /ATOUT/);
    assert.match(atout1, />1</);
    assert.match(atout1, /aria-label="Atout 1"/);

    const atout21 = renderCardSvg('atout-21');
    assert.ok(atout21);
    assert.match(atout21, />21</);
    assert.match(atout21, /aria-label="Atout 21"/);

    const excuse = renderCardSvg('excuse');
    assert.ok(excuse);
    assert.match(excuse, /EXCUSE/);
    assert.match(excuse, /aria-label="L&apos;Excuse"/, 'apostrophe échappée dans l attribut XML');
  });

  it('retourne null pour une carte inconnue', () => {
    for (const id of ['nope', 'hearts-foo', 'atout-99', 'joker-blue', '', '../../etc', 'hearts-ace" onload="x']) {
      assert.equal(renderCardSvg(id), null, `id inconnu : ${id}`);
    }
  });

  it("n'émet aucun caractère XML brut dangereux dans les attributs", () => {
    const svg = renderCardSvg('excuse');
    assert.ok(svg);
    assert.doesNotMatch(svg, /aria-label="L'Excuse"/, 'apostrophe brute interdite dans un attribut');
    assert.match(svg, /&apos;/);
  });
});
