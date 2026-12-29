import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { editorModeToNumber, editorNumberToMode } from './editor-mode.js';

describe('Préférence de mode éditeur', () => {
  it('convertit les modes API sans définir le format du contenu', () => {
    assert.equal(editorModeToNumber('wysiwyg'), 0);
    assert.equal(editorModeToNumber('markdown'), 1);
    assert.equal(editorNumberToMode(0), 'wysiwyg');
    assert.equal(editorNumberToMode(1), 'markdown');
    assert.equal(editorNumberToMode(99), 'wysiwyg');
  });
});
