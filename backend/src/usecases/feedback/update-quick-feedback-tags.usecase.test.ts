import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UpdateQuickFeedbackTagsUseCase } from './update-quick-feedback-tags.usecase.js';
import { InMemoryFeedbackRepository } from '../../../test/helpers/in-memory-feedback.repository.js';
import { ForbiddenError, ValidationError } from '../../errors/domain.errors.js';

describe('UpdateQuickFeedbackTagsUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: UpdateQuickFeedbackTagsUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    useCase = new UpdateQuickFeedbackTagsUseCase(repo);
  });

  it('permet à un administrateur de choisir les tags rapides et dédoublonne les identifiants', async () => {
    const result = await useCase.execute({ requesterProfil: 2, tagIds: [2, 3, 2] });

    assert.deepEqual(result.filter((tag) => tag.isQuickAccess).map((tag) => tag.id), [2, 3]);
    assert.equal(result.find((tag) => tag.id === 1)!.isQuickAccess, false);
  });

  it('permet de vider la liste des tags rapides', async () => {
    const result = await useCase.execute({ requesterProfil: 2, tagIds: [] });
    assert.equal(result.some((tag) => tag.isQuickAccess), false);
  });

  it('interdit la gestion des tags rapides à un non-administrateur', async () => {
    await assert.rejects(
      useCase.execute({ requesterProfil: 0, tagIds: [1] }),
      ForbiddenError
    );
    assert.equal(repo.tags.every((tag) => tag.isQuickAccess), true);
  });

  it('refuse un tag inexistant', async () => {
    await assert.rejects(
      useCase.execute({ requesterProfil: 2, tagIds: [999] }),
      ValidationError
    );
  });
});
