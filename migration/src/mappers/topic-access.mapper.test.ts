import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveTopicAccess } from './topic-access.mapper.js';

type AccessLevel = 'espace' | 'section' | 'groupe' | 'theme';

function right(level: AccessLevel, entityId: number, intervenantId: number) {
  return { level, entityId, intervenantId };
}

function context(rights: ReturnType<typeof right>[] = []) {
  return {
    themes: [
      { id: 100, groupeId: 10, titre: 'Topic', statutThemeId: 1, ordre: 1 },
    ],
    groupes: [
      {
        id: 10,
        campagneId: 1,
        titre: 'Groupe',
        espaceId: 1,
        sectionId: 20,
        statutGroupeId: 1,
        ordre: 1,
      },
    ],
    sections: [
      { id: 20, espaceId: 1, libelle: 'Section', ordre: 1 },
    ],
    espaces: [
      {
        id: 1,
        campagneId: 1,
        libelle: 'Espace',
        type: 1,
        accesRestreint: false,
        ordre: 1,
      },
    ],
    rights,
    campaignIntervenantIds: [1, 2, 3],
    mjIntervenantIds: [1],
  };
}

function contextWithRestrictedEspace(rights: ReturnType<typeof right>[] = []) {
  const base = context(rights);
  return {
    ...base,
    espaces: base.espaces.map((espace) => ({ ...espace, accesRestreint: true })),
  };
}

test('le droit du thème est prioritaire sur les droits des niveaux parents', () => {
  const result = resolveTopicAccess(100, context([
    right('espace', 1, 1),
    right('espace', 1, 2),
    right('espace', 1, 3),
    right('section', 20, 1),
    right('section', 20, 2),
    right('section', 20, 3),
    right('groupe', 10, 1),
    right('groupe', 10, 2),
    right('groupe', 10, 3),
    right('theme', 100, 2),
  ]));

  assert.deepEqual(result, { isPrivate: true, allowedIntervenantIds: [2] });
});

test('à défaut, le droit le plus proche est groupe puis section puis espace', () => {
  const groupResult = resolveTopicAccess(100, context([
    right('espace', 1, 1),
    right('section', 20, 1),
    right('groupe', 10, 1),
    right('groupe', 10, 2),
  ]));
  assert.deepEqual(groupResult, { isPrivate: true, allowedIntervenantIds: [1, 2] });

  const sectionResult = resolveTopicAccess(100, context([
    right('espace', 1, 1),
    right('section', 20, 1),
    right('section', 20, 3),
  ]));
  assert.deepEqual(sectionResult, { isPrivate: true, allowedIntervenantIds: [1, 3] });

  const espaceResult = resolveTopicAccess(100, contextWithRestrictedEspace([
    right('espace', 1, 2),
  ]));
  assert.deepEqual(espaceResult, { isPrivate: true, allowedIntervenantIds: [2] });
});

test('le topic est public lorsque tous les intervenants de la campagne ont accès', () => {
  const result = resolveTopicAccess(100, context([
    right('theme', 100, 3),
    right('theme', 100, 1),
    right('theme', 100, 2),
  ]));

  assert.deepEqual(result, { isPrivate: false, allowedIntervenantIds: [1, 2, 3] });
});

test('le topic reste public lorsqu’aucun droit n’est défini dans sa branche', () => {
  const result = resolveTopicAccess(100, context());

  assert.deepEqual(result, { isPrivate: false, allowedIntervenantIds: [1, 2, 3] });
});

test('les droits d’une autre branche ne sont pas hérités', () => {
  const result = resolveTopicAccess(100, context([
    right('theme', 999, 1),
    right('groupe', 999, 1),
    right('section', 999, 1),
    right('espace', 999, 1),
  ]));

  assert.deepEqual(result, { isPrivate: false, allowedIntervenantIds: [1, 2, 3] });
});

test('acces_restreint à 1 sans utilisateur rattaché réserve l’espace au MJ', () => {
  const result = resolveTopicAccess(100, contextWithRestrictedEspace());

  assert.deepEqual(result, { isPrivate: true, allowedIntervenantIds: [1] });
});

test('acces_restreint à 0 laisse l’espace public sans utilisateur rattaché', () => {
  const result = resolveTopicAccess(100, context());

  assert.deepEqual(result, { isPrivate: false, allowedIntervenantIds: [1, 2, 3] });
});

test('acces_restreint à 0 prime sur les droits partiels de l’espace', () => {
  const result = resolveTopicAccess(100, context([
    right('espace', 1, 2),
  ]));

  assert.deepEqual(result, { isPrivate: false, allowedIntervenantIds: [1, 2, 3] });
});

test('les droits descendants étendent l’accès d’un espace restreint sans le rendre public', () => {
  const result = resolveTopicAccess(100, contextWithRestrictedEspace([
    right('theme', 100, 1),
    right('theme', 100, 2),
    right('theme', 100, 3),
  ]));

  assert.deepEqual(result, { isPrivate: true, allowedIntervenantIds: [1, 2, 3] });
});

test('le droit descendant le plus proche remplace les droits des parents restreints', () => {
  const result = resolveTopicAccess(100, contextWithRestrictedEspace([
    right('espace', 1, 1),
    right('section', 20, 1),
    right('groupe', 10, 1),
    right('groupe', 10, 2),
    right('theme', 100, 2),
    right('theme', 100, 3),
  ]));

  assert.deepEqual(result, { isPrivate: true, allowedIntervenantIds: [2, 3] });
});

test('acces_restreint à 1 garde le caractère privé même si tous les intervenants ont un droit', () => {
  const result = resolveTopicAccess(100, contextWithRestrictedEspace([
    right('espace', 1, 1),
    right('espace', 1, 2),
    right('espace', 1, 3),
  ]));

  assert.deepEqual(result, { isPrivate: true, allowedIntervenantIds: [1, 2, 3] });
});
