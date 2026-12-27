import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CreateFeedbackCommentUseCase } from './create-feedback-comment.usecase.js';
import { InMemoryFeedbackRepository, makeFeedback } from '../../../test/helpers/in-memory-feedback.repository.js';
import { FeedbackNotFoundError, ValidationError } from '../../errors/domain.errors.js';

describe('CreateFeedbackCommentUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: CreateFeedbackCommentUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    repo.feedbacks = [makeFeedback({ id: 1 })];
    useCase = new CreateFeedbackCommentUseCase(repo);
  });

  it('ajoute un commentaire HTML riche assaini au feedback pour l’utilisateur authentifié', async () => {
    const result = await useCase.execute({
      feedbackId: 1,
      userId: 7,
      content: '<p>Premier <strong>commentaire</strong></p><script>alert(1)</script>',
    });

    assert.equal(result.feedbackId, 1);
    assert.equal(result.authorId, 7);
    assert.match(result.content, /<strong>commentaire<\/strong>/);
    assert.doesNotMatch(result.content, /<script|alert\(/i);
    assert.equal(repo.comments.length, 1);
  });

  it('refuse un commentaire vide ou uniquement dangereux', async () => {
    await assert.rejects(
      useCase.execute({ feedbackId: 1, userId: 7, content: '<p><br></p>' }),
      ValidationError
    );
    await assert.rejects(
      useCase.execute({ feedbackId: 1, userId: 7, content: '<script>alert(1)</script>' }),
      ValidationError
    );
    assert.equal(repo.comments.length, 0);
  });

  it('refuse un commentaire trop long', async () => {
    await assert.rejects(
      useCase.execute({ feedbackId: 1, userId: 7, content: `<p>${'a'.repeat(10001)}</p>` }),
      ValidationError
    );
  });

  it('refuse les balises privées ou spécifiques au forum dans un commentaire', async () => {
    await assert.rejects(
      useCase.execute({ feedbackId: 1, userId: 7, content: '[private=admin]Secret[/private]' }),
      ValidationError
    );
    assert.equal(repo.comments.length, 0);
  });

  it('refuse de commenter un feedback inexistant', async () => {
    await assert.rejects(
      useCase.execute({ feedbackId: 999, userId: 7, content: '<p>Commentaire</p>' }),
      FeedbackNotFoundError
    );
  });
});
