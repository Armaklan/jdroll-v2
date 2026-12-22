import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHjPrivateBlock } from './hj.mapper.js';
import { SourceHjPost } from '../types.js';

function hjPost(overrides: Partial<SourceHjPost> = {}): SourceHjPost {
  return {
    id: 10,
    postThemeId: 2,
    intervenantFromId: 50,
    intervenantFromNom: 'H&eacute;ra&iuml;s Abayancehill',
    contenu: '<p>Question HJ sur la sc&egrave;ne</p>',
    dateCreation: '2022-05-26 19:30:00',
    reponses: [],
    destinataireIds: [],
    ...overrides,
  };
}

test('buildHjPrivateBlock préfixe le post initial avec le nom de l\'intervenant, comme les réponses', () => {
  const source = hjPost({
    reponses: [
      {
        id: 100,
        hjPostId: 10,
        intervenantId: 43,
        intervenantNom: 'Maitre du Jeu',
        contenu: 'R&eacute;ponse du MJ',
        dateCreation: '2022-05-26 20:00:00',
      },
      {
        id: 101,
        hjPostId: 10,
        intervenantId: 43,
        intervenantNom: 'Maitre du Jeu',
        contenu: 'Seconde r&eacute;ponse',
        dateCreation: '2022-05-26 20:10:00',
      },
    ],
  });

  assert.equal(
    buildHjPrivateBlock(source, ['Héraïs Abayancehill']),
    [
      '[private=Héraïs Abayancehill]',
      '<p><strong>Héraïs Abayancehill :</strong> Question HJ sur la sc&egrave;ne</p>',
      '<p><strong>Maitre du Jeu :</strong> R&eacute;ponse du MJ</p>',
      '<p><strong>Maitre du Jeu :</strong> Seconde r&eacute;ponse</p>',
      '[/private]',
    ].join('\n')
  );
});

test('buildHjPrivateBlock sans réponse préfixe aussi le post initial avec le nom de l\'intervenant', () => {
  assert.equal(
    buildHjPrivateBlock(hjPost({ contenu: 'Une simple question' }), ['Héraïs Abayancehill']),
    [
      '[private=Héraïs Abayancehill]',
      '<p><strong>Héraïs Abayancehill :</strong> Une simple question</p>',
      '[/private]',
    ].join('\n')
  );
});

test('buildHjPrivateBlock avec plusieurs cibles les sépare par des virgules dans la balise private', () => {
  const block = buildHjPrivateBlock(hjPost(), [
    'Héraïs Abayancehill',
    'Jeremy Elgmoore',
    'Maitre du Jeu',
  ]);

  assert.ok(block.startsWith('[private=Héraïs Abayancehill,Jeremy Elgmoore,Maitre du Jeu]'));
});

test('buildHjPrivateBlock décode les entités du nom de l\'intervenant cible et du préfixe auteur', () => {
  const block = buildHjPrivateBlock(
    hjPost({ intervenantFromNom: 'Gw&eacute;na&euml;lle' }),
    ['Gwénaëlle']
  );

  assert.ok(block.startsWith('[private=Gwénaëlle]'));
  assert.ok(block.includes('<strong>Gwénaëlle :</strong>'));
});

test('buildHjPrivateBlock injecte le préfixe auteur dans un contenu avec balises HTML multiples', () => {
  const block = buildHjPrivateBlock(
    hjPost({ contenu: '<p>Première question</p><p>Deuxième paragraphe</p>' }),
    ['Héraïs Abayancehill']
  );

  assert.ok(block.includes('<p><strong>Héraïs Abayancehill :</strong> Première question</p>'));
});

test('buildHjPrivateBlock utilise le nom décodé de l\'auteur pour le préfixe même avec plusieurs cibles', () => {
  const block = buildHjPrivateBlock(
    hjPost({ intervenantFromNom: 'H&eacute;ra&iuml;s Abayancehill' }),
    ['Héraïs Abayancehill', 'Jeremy Elgmoore']
  );

  assert.ok(block.includes('<p><strong>Héraïs Abayancehill :</strong>'));
});
