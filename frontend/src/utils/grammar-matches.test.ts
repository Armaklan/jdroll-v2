import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GrammarMatch } from '../api/grammar';
import { updateGrammarMatchesAfterReplacement } from './grammar-matches';

function match(offset: number, length: number, ruleId: string): GrammarMatch {
  return {
    offset,
    length,
    ruleId,
    message: ruleId,
    shortMessage: ruleId,
    replacements: [],
    category: 'Test',
  };
}

describe('updateGrammarMatchesAfterReplacement', () => {
  it('conserve les autres suggestions et décale celles qui suivent le remplacement', () => {
    const before = match(0, 7, 'BEFORE');
    const applied = match(8, 5, 'APPLIED');
    const after = match(14, 7, 'AFTER');
    const matches = [before, applied, after];

    const result = updateGrammarMatchesAfterReplacement(matches, applied, 'tout le monde');

    assert.deepEqual(
      result.map(({ offset, length, ruleId }) => ({ offset, length, ruleId })),
      [
        { offset: 0, length: 7, ruleId: 'BEFORE' },
        { offset: 22, length: 7, ruleId: 'AFTER' },
      ]
    );
    assert.equal(after.offset, 14, 'ne modifie pas les matches d’origine');
  });

  it('retire les suggestions chevauchées et gère un remplacement plus court', () => {
    const applied = match(10, 5, 'APPLIED');
    const matches = [
      match(8, 4, 'OVERLAP_BEFORE'),
      applied,
      match(12, 2, 'OVERLAP_INSIDE'),
      match(15, 3, 'ADJACENT_AFTER'),
    ];

    const result = updateGrammarMatchesAfterReplacement(matches, applied, 'x');

    assert.deepEqual(
      result.map(({ offset, length, ruleId }) => ({ offset, length, ruleId })),
      [{ offset: 11, length: 3, ruleId: 'ADJACENT_AFTER' }]
    );
  });

  it('conserve les suggestions indépendantes quand le remplacement a la même longueur', () => {
    const applied = match(5, 3, 'APPLIED');
    const other = match(20, 4, 'OTHER');

    const result = updateGrammarMatchesAfterReplacement([applied, other], applied, 'abc');

    assert.deepEqual(result, [other]);
  });
});
