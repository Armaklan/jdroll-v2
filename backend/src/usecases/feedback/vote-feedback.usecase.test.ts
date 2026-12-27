import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VoteFeedbackUseCase } from './vote-feedback.usecase.js';
import { InMemoryFeedbackRepository, makeFeedback } from '../../../test/helpers/in-memory-feedback.repository.js';
import { FeedbackAlreadyVotedError, FeedbackNotFoundError } from '../../errors/domain.errors.js';

describe('VoteFeedbackUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: VoteFeedbackUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    repo.feedbacks = [makeFeedback({ id: 1 })];
    useCase = new VoteFeedbackUseCase(repo);
  });

  it('ajoute un vote et retourne le compteur ainsi que l’état du votant', async () => {
    const result = await useCase.execute({ feedbackId: 1, userId: 7 });

    assert.equal(result.votesCount, 1);
    assert.equal(result.hasVoted, true);
    assert.equal(repo.votes.length, 1);
  });

  it('refuse un second vote du même utilisateur sans changer le compteur', async () => {
    await useCase.execute({ feedbackId: 1, userId: 7 });

    await assert.rejects(
      useCase.execute({ feedbackId: 1, userId: 7 }),
      FeedbackAlreadyVotedError
    );
    assert.equal(repo.votes.length, 1);
    assert.equal((await repo.findById(1, 7))!.votesCount, 1);
  });

  it('autorise des utilisateurs différents à voter pour le même feedback', async () => {
    await useCase.execute({ feedbackId: 1, userId: 7 });
    const result = await useCase.execute({ feedbackId: 1, userId: 8 });

    assert.equal(result.votesCount, 2);
    assert.equal(result.hasVoted, true);
    assert.equal((await repo.findById(1, 7))!.hasVoted, true);
  });

  it('refuse de voter pour un feedback inexistant', async () => {
    await assert.rejects(
      useCase.execute({ feedbackId: 999, userId: 7 }),
      FeedbackNotFoundError
    );
  });
});
