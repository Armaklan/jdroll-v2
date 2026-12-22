import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixWindows1252 } from './windows-1252.js';

test('fixWindows1252 convertit U+0092 (byte 0x92 cp1252) en apostrophe typographique U+2019', () => {
  // Le byte 0x92 en Windows-1252 est lu à tort comme U+0092 (contrôle C1) par un décodage ISO-8859-1 strict
  const input = 'Capture_d\u0092écran_2017-07-03.png';
  const expected = 'Capture_d\u2019écran_2017-07-03.png';
  assert.equal(fixWindows1252(input), expected);
});

test('fixWindows1252 convertit toute la plage C1 Windows-1252', () => {
  const cases: [string, string][] = [
    ['\u0080', '\u20AC'], // €
    ['\u0091', '\u2018'], // '
    ['\u0092', '\u2019'], // '
    ['\u0093', '\u201C'], // "
    ['\u0094', '\u201D'], // "
    ['\u0095', '\u2022'], // •
    ['\u0096', '\u2013'], // –
    ['\u0097', '\u2014'], // —
    ['\u0099', '\u2122'], // ™
    ['\u009F', '\u0178'], // Ÿ
  ];
  for (const [input, expected] of cases) {
    assert.equal(fixWindows1252(input), expected, `U+${input.codePointAt(0)!.toString(16)} devrait devenir U+${expected.codePointAt(0)!.toString(16)}`);
  }
});

test('fixWindows1252 laisse inchangés les caractères hors plage C1', () => {
  assert.equal(fixWindows1252('Hello World'), 'Hello World');
  assert.equal(fixWindows1252('éàâêëîïôöùûüç'), 'éàâêëîïôöùûüç');
  assert.equal(fixWindows1252("l'école"), "l'école");
  assert.equal(fixWindows1252(''), '');
});

test('fixWindows1252 corrige une URL d\'image complète avec apostrophe', () => {
  const input = 'http://www.espritjdr.net/Upload/campagnes/189/13421/32127/post_attente_112/Capture_d\u0092écran_2017-07-03_à_23_47_32.png';
  const expected = 'http://www.espritjdr.net/Upload/campagnes/189/13421/32127/post_attente_112/Capture_d\u2019écran_2017-07-03_à_23_47_32.png';
  assert.equal(fixWindows1252(input), expected);
});

test('fixWindows1252 gère null et undefined', () => {
  assert.equal(fixWindows1252(null), null);
  assert.equal(fixWindows1252(undefined), undefined);
});

test('fixWindows1252 corrige le contenu HTML avec entités préservées', () => {
  const input = '<p>Tenancier d&#39;auberge</p><img src="Capture_d\u0092écran.png">';
  const expected = '<p>Tenancier d&#39;auberge</p><img src="Capture_d\u2019écran.png">';
  assert.equal(fixWindows1252(input), expected);
});
