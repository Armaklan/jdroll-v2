import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UpdateFeedbackStatusUseCase } from './update-feedback-status.usecase.js';
import { InMemoryFeedbackRepository, makeFeedback } from '../../../test/helpers/in-memory-feedback.repository.js';
import { FeedbackNotFoundError, ForbiddenError, ValidationError } from '../../errors/domain.errors.js';
import type { FeedbackStatus } from '../../types/index.js';

describe('UpdateFeedbackStatusUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: UpdateFeedbackStatusUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    repo.feedbacks = [makeFeedback({ id: 1 })];
    useCase = new UpdateFeedbackStatusUseCase(repo);
  });

  it('permet à un administrateur d’appliquer les trois statuts métier', async () => {
    for (const status of ['planifie', 'rejete', 'nouveau'] as FeedbackStatus[]) {
      const result = await useCase.execute({ id: 1, requesterProfil: 2, requesterId: 1, status });
      assert.equal(result.status, status);
    }
  });

  it('permet à un administrateur de clôturer un feedback', async () => {
    const result = await useCase.execute({
      id: 1,
      requesterProfil: 2,
      requesterId: 1,
      status: 'cloture',
    });

    assert.equal(result.status, 'cloture');
  });

  it('interdit le changement de statut à un non-administrateur', async () => {
    await assert.rejects(
      useCase.execute({ id: 1, requesterProfil: 0, requesterId: 2, status: 'rejete' }),
      ForbiddenError
    );
    assert.equal(repo.feedbacks[0].status, 'nouveau');
  });

  it('refuse un statut inconnu', async () => {
    await assert.rejects(
      useCase.execute({ id: 1, requesterProfil: 2, requesterId: 1, status: 'archive' as FeedbackStatus }),
      ValidationError
    );
  });

  it('signale un feedback inexistant', async () => {
    await assert.rejects(
      useCase.execute({ id: 999, requesterProfil: 2, requesterId: 1, status: 'planifie' }),
      FeedbackNotFoundError
    );
  });
});
