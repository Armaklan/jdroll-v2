import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidCardImageUrl } from './card-game-image.js';

describe('isValidCardImageUrl', () => {
  it('accepte les URL HTTP(S) valides', () => {
    assert.equal(isValidCardImageUrl('https://example.com/cartes/as.png'), true);
    assert.equal(isValidCardImageUrl('http://example.com/cartes/as.png'), true);
    assert.equal(isValidCardImageUrl('HTTPS://EXAMPLE.COM/A.PNG'), true);
    assert.equal(isValidCardImageUrl('https://example.com:8443/a/b.png?x=1&y=2'), true);
  });

  it('accepte les chemins locaux d upload /files/... (URL relative valide)', () => {
    assert.equal(isValidCardImageUrl('/files/uploads/carte-1.png'), true);
    assert.equal(isValidCardImageUrl('/files/campaigns/10/card-game/abc123.webp'), true);
  });

  it('accepte le chemin local sûr /api/card-images/<id> des cartes standard', () => {
    assert.equal(isValidCardImageUrl('/api/card-images/hearts-ace'), true);
    assert.equal(isValidCardImageUrl('/api/card-images/atout-21'), true);
    assert.equal(isValidCardImageUrl('/api/card-images/joker-red'), true);
    assert.equal(isValidCardImageUrl('/api/card-images/excuse'), true);
  });

  it('refuse les chemins /api/card-images/ avec traversée de répertoire', () => {
    assert.equal(isValidCardImageUrl('/api/card-images/../secret'), false);
    assert.equal(isValidCardImageUrl('/api/card-images/..\\secret'), false);
  });

  it("refuse les chaînes qui ne sont pas des URL valides ('x')", () => {
    assert.equal(isValidCardImageUrl('x'), false);
    assert.equal(isValidCardImageUrl('pas une url'), false);
    assert.equal(isValidCardImageUrl(''), false);
    assert.equal(isValidCardImageUrl('   '), false);
  });

  it('refuse les schémas dangereux ou non HTTP (javascript:, data:, ftp:)', () => {
    assert.equal(isValidCardImageUrl('javascript:alert(1)'), false);
    assert.equal(isValidCardImageUrl('javascript:void(0)'), false);
    assert.equal(isValidCardImageUrl('data:image/png;base64,iVBORw0KGgo='), false);
    assert.equal(isValidCardImageUrl('ftp://example.com/a.png'), false);
    assert.equal(isValidCardImageUrl('file:///etc/passwd'), false);
  });

  it('refuse les chemins locaux avec traversée de répertoire', () => {
    assert.equal(isValidCardImageUrl('/files/../secret.png'), false);
    assert.equal(isValidCardImageUrl('/files/uploads/../../etc/passwd'), false);
    assert.equal(isValidCardImageUrl('/files/..\\secret.png'), false);
  });

  it('refuse les chemins relatifs hors /files/ et les URL protocol-relatives', () => {
    assert.equal(isValidCardImageUrl('images/a.png'), false);
    assert.equal(isValidCardImageUrl('./a.png'), false);
    assert.equal(isValidCardImageUrl('/autre/chemin/a.png'), false);
    assert.equal(isValidCardImageUrl('//evil.com/a.png'), false);
  });
});
