import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CreateFeedbackUseCase } from './create-feedback.usecase.js';
import { InMemoryFeedbackRepository } from '../../../test/helpers/in-memory-feedback.repository.js';
import { ValidationError } from '../../errors/domain.errors.js';

describe('CreateFeedbackUseCase', () => {
  let repo: InMemoryFeedbackRepository;
  let useCase: CreateFeedbackUseCase;

  beforeEach(() => {
    repo = new InMemoryFeedbackRepository();
    useCase = new CreateFeedbackUseCase(repo);
  });

  it('crée un feedback authentifié avec HTML riche assaini, tags normalisés et statut nouveau', async () => {
    const result = await useCase.execute({
      userId: 7,
      title: '  Améliorer le clavier  ',
      description: '<h2>Constat</h2><p>Description <strong>riche</strong></p><script>alert(1)</script>',
      tags: [' Bugs ', 'bugs', ' Nouvelle idée '],
    });

    assert.equal(result.title, 'Améliorer le clavier');
    assert.equal(result.status, 'nouveau');
    assert.equal(result.authorId, 7);
    assert.match(result.description, /<h2>Constat<\/h2>/);
    assert.match(result.description, /<strong>riche<\/strong>/);
    assert.doesNotMatch(result.description, /<script|alert\(/i);
    assert.deepEqual(result.tags.map((tag) => tag.name), ['Bugs', 'Nouvelle idée']);
    assert.equal(repo.feedbacks.length, 1);
  });

  it('refuse un titre vide', async () => {
    await assert.rejects(
      useCase.execute({ userId: 7, title: '   ', description: '<p>Texte</p>', tags: ['Bugs'] }),
      ValidationError
    );
  });

  it('refuse une description HTML vide ou uniquement dangereuse', async () => {
    await assert.rejects(
      useCase.execute({ userId: 7, title: 'Titre', description: '<p><br></p>', tags: ['Bugs'] }),
      ValidationError
    );
    await assert.rejects(
      useCase.execute({ userId: 7, title: 'Titre', description: '<script>alert(1)</script>', tags: ['Bugs'] }),
      ValidationError
    );
  });

  it('exige au moins un tag et refuse les tags vides ou trop nombreux', async () => {
    await assert.rejects(
      useCase.execute({ userId: 7, title: 'Titre', description: '<p>Texte</p>', tags: [] }),
      ValidationError
    );
    await assert.rejects(
      useCase.execute({ userId: 7, title: 'Titre', description: '<p>Texte</p>', tags: ['  '] }),
      ValidationError
    );
    await assert.rejects(
      useCase.execute({
        userId: 7,
        title: 'Titre',
        description: '<p>Texte</p>',
        tags: Array.from({ length: 11 }, (_, index) => `Tag ${index}`),
      }),
      ValidationError
    );
  });

  it('refuse les balises privées ou spécifiques au forum dans le HTML', async () => {
    for (const description of [
      '[private=admin]Secret[/private]',
      '[hide=Secret]Contenu[/hide]',
      '[pnj=Bob]Bob[/pnj]',
      '[carte=1]Carte[/carte]',
    ]) {
      await assert.rejects(
        useCase.execute({ userId: 7, title: 'Titre', description, tags: ['Bugs'] }),
        ValidationError
      );
    }
    assert.equal(repo.feedbacks.length, 0);
  });
});
