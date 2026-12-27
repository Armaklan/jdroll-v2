import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UpdateFeedbackUseCase } from './update-feedback.usecase.js';
import { InMemoryFeedbackRepository, makeFeedback } from '../../../test/helpers/in-memory-feedback.repository.js';
import { FeedbackNotFoundError, ForbiddenError } from '../../errors/domain.errors.js';

describe('UpdateFeedbackUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: UpdateFeedbackUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    repo.feedbacks = [makeFeedback({ id: 1, status: 'planifie', createdAt: '2025-12-31 23:00:00' })];
    repo.votes = [{ feedbackId: 1, userId: 8 }];
    useCase = new UpdateFeedbackUseCase(repo);
  });

  it('permet à un administrateur de modifier le titre, le HTML et les tags sans perdre statut/votes/date', async () => {
    const result = await useCase.execute({
      id: 1,
      requesterId: 1,
      requesterProfil: 2,
      title: 'Titre modifié',
      description: '<p>Nouveau <strong>contenu</strong></p><img src="x" onerror="alert(1)">',
      tags: ['Fonctionnalité', 'Urgent'],
    });

    assert.equal(result.title, 'Titre modifié');
    assert.match(result.description, /<strong>contenu<\/strong>/);
    assert.doesNotMatch(result.description, /onerror/);
    assert.deepEqual(result.tags.map((tag) => tag.name), ['Fonctionnalité', 'Urgent']);
    assert.equal(result.status, 'planifie');
    assert.equal(result.votesCount, 1);
    assert.equal(result.createdAt, '2025-12-31 23:00:00');
  });

  it('interdit la modification à un non-administrateur', async () => {
    await assert.rejects(
      useCase.execute({
        id: 1,
        requesterId: 2,
        requesterProfil: 0,
        title: 'Modification interdite',
        description: '<p>Interdite</p>',
        tags: ['Bugs'],
      }),
      ForbiddenError
    );
    assert.equal(repo.feedbacks[0].title, 'Feedback de test');
  });

  it('signale un feedback inexistant', async () => {
    await assert.rejects(
      useCase.execute({
        id: 999,
        requesterId: 1,
        requesterProfil: 2,
        title: 'Titre',
        description: '<p>Texte</p>',
        tags: ['Bugs'],
      }),
      FeedbackNotFoundError
    );
  });
});
