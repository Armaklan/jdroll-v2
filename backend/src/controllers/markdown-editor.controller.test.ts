import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { updateProfileSchema } from './auth.controller.js';
import {
  createPostBodySchema,
  saveDraftBodySchema,
  updatePostBodySchema,
  createTopicBodySchema,
} from './campaign.controller.js';

describe('Contrats HTTP de l’éditeur Markdown', () => {
  it('accepte la préférence de mode par défaut dans le profil', () => {
    assert.deepEqual(
      updateProfileSchema.parse({ defaultEditor: 'markdown' }),
      { defaultEditor: 'markdown' }
    );
    assert.throws(() => updateProfileSchema.parse({ defaultEditor: 'invalid' }));
  });

  it('accepte le mode éditeur à la création et à la modification d’un post', () => {
    assert.equal(createPostBodySchema.parse({ content: '**texte**', editor: 1 }).editor, 1);
    assert.equal(updatePostBodySchema.parse({ content: '<p>texte</p>', editor: 0 }).editor, 0);
    assert.throws(() => createPostBodySchema.parse({ content: 'texte', editor: 2 }));
  });

  it('accepte le mode éditeur dans les brouillons et les premiers messages', () => {
    assert.equal(saveDraftBodySchema.parse({ content: '**brouillon**', editor: 1 }).editor, 1);
    assert.equal(
      createTopicBodySchema.parse({
        title: 'Sujet',
        firstPostContent: '**texte**',
        firstPostEditor: 1,
      }).firstPostEditor,
      1
    );
  });
});
