import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCardGameTopicAccess,
  createCardGamePost,
  generateDrawPostContent,
  generatePlayPostContent,
} from './card-game-post.js';
import {
  ForbiddenError,
  TopicClosedError,
  TopicNotFoundError,
  ValidationError,
} from '../../errors/domain.errors.js';
import {
  CAMPAIGN_ID,
  MJ_ID,
  PLAYER_ID,
  FakeEventBus,
  FakeForumRepository,
  makeTopic,
} from '../../../test/helpers/card-game-fakes.js';
import type { CardGameCard } from '../../types/card-game.js';

const card: CardGameCard = { id: 'c1', label: 'As de Cœur', imageUrl: null };

describe('generateDrawPostContent', () => {
  it('annonce une pioche sans révéler l identité de la carte', () => {
    const content = generateDrawPostContent('alice');
    assert.match(content, /a pioché une carte/);
    assert.match(content, /alice/);
    assert.doesNotMatch(content, /As de Cœur/);
    assert.doesNotMatch(content, /<img/);
  });

  it('affiche et échappe le nom du deck sans révéler la carte piochée', () => {
    const content = generateDrawPostContent('alice', 'Réserve <MJ>');
    assert.match(content, /Deck - Réserve &lt;MJ&gt;/);
    assert.doesNotMatch(content, /Réserve <MJ>/);
    assert.doesNotMatch(content, /As de Cœur/);
  });

  it('échappe le username dans le HTML', () => {
    const content = generateDrawPostContent('<script>alert(1)</script>');
    assert.doesNotMatch(content, /<script>/);
    assert.match(content, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });
});

describe('generatePlayPostContent', () => {
  it('indique l action et la carte jouée, avec image si fournie', () => {
    const content = generatePlayPostContent('alice', {
      id: 'custom-1',
      label: 'Carte <Magique>',
      imageUrl: 'https://example.com/a.png" onerror="alert(1)',
    });

    assert.match(content, /a joué la carte/);
    assert.match(content, /alice/);
    assert.match(content, /Carte &lt;Magique&gt;/);
    assert.doesNotMatch(content, /Carte <Magique>/);
    assert.match(content, /<img/);
    assert.match(content, /https:\/\/example\.com\/a\.png&quot; onerror=&quot;alert\(1\)/);
    assert.doesNotMatch(content, /" onerror="/);
  });

  it('sans image, ne génère pas de balise img', () => {
    const content = generatePlayPostContent('alice', card);
    assert.match(content, /As de Cœur/);
    assert.doesNotMatch(content, /<img/);
  });

  it('mentionne le propriétaire de la main quand le MJ joue pour un autre membre', () => {
    const content = generatePlayPostContent('mj', card, 'bob');
    assert.match(content, /de la main de/);
    assert.match(content, /bob/);
  });

  it('affiche le nom du deck dans le post de carte jouée', () => {
    const content = generatePlayPostContent('alice', card, undefined, 'Réserve MJ');
    assert.match(content, /Deck - Réserve MJ/);
    assert.match(content, /As de Cœur/);
  });

  it('échappe le username et le propriétaire', () => {
    const content = generatePlayPostContent('<b>mj</b>', card, '<i>bob</i>');
    assert.doesNotMatch(content, /<b>mj<\/b>/);
    assert.doesNotMatch(content, /<i>bob<\/i>/);
    assert.match(content, /&lt;b&gt;mj&lt;\/b&gt;/);
    assert.match(content, /&lt;i&gt;bob&lt;\/i&gt;/);
  });
});

describe('assertCardGameTopicAccess', () => {
  let forum: FakeForumRepository;

  beforeEach(() => {
    forum = new FakeForumRepository();
  });

  it('leve TopicNotFoundError si le sujet n existe pas', async () => {
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      TopicNotFoundError
    );
  });

  it('exige que le sujet appartienne a la campagne', async () => {
    forum.topics.push(makeTopic({ id: 100, campagneId: 777 }));
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ValidationError
    );
    forum.topics.push(makeTopic({ id: 101, campagneId: null }));
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 101, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ValidationError
    );
  });

  it('refuse un sujet ferme pour un non-MJ mais l autorise pour le MJ', async () => {
    forum.topics.push(makeTopic({ id: 100, isClosed: 1 }));
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      TopicClosedError
    );
    const topic = await assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: MJ_ID });
    assert.equal(topic.id, 100);
  });

  it('refuse un sujet prive sans droit de lecture, l autorise avec can_read', async () => {
    forum.topics.push(makeTopic({ id: 100, isPrivate: 1 }));
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ForbiddenError
    );

    forum.canReadUserIds.add(PLAYER_ID);
    const topic = await assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID });
    assert.equal(topic.id, 100);
  });

  it('refuse un sujet privé à un ancien participant encore dans can_read', async () => {
    forum.topics.push(makeTopic({ id: 100, isPrivate: 1 }));
    forum.canReadUserIds.add(PLAYER_ID);
    forum.participantIds.delete(PLAYER_ID);

    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ForbiddenError
    );
  });

  it('autorise un sujet privé à un observateur associé', async () => {
    forum.topics.push(makeTopic({ id: 100, isPrivate: 1 }));
    forum.canReadUserIds.add(PLAYER_ID);
    forum.participantIds.delete(PLAYER_ID);
    forum.observerIds.add(PLAYER_ID);

    const topic = await assertCardGameTopicAccess(forum.asRepository(), {
      topicId: 100,
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
    });

    assert.equal(topic.id, 100);
  });

  it('refuse un sujet public a un non-participant', async () => {
    forum.topics.push(makeTopic({ id: 100, isPrivate: 0 }));
    forum.participantIds.delete(PLAYER_ID);
    await assert.rejects(
      () => assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID }),
      ForbiddenError
    );
  });

  it('accepte un sujet public pour un participant', async () => {
    forum.topics.push(makeTopic({ id: 100, isPrivate: 0 }));
    const topic = await assertCardGameTopicAccess(forum.asRepository(), { topicId: 100, campaignId: CAMPAIGN_ID, userId: PLAYER_ID });
    assert.equal(topic.id, 100);
  });
});

describe('createCardGamePost', () => {
  let forum: FakeForumRepository;
  let eventBus: FakeEventBus;

  beforeEach(() => {
    forum = new FakeForumRepository();
    eventBus = new FakeEventBus();
    forum.topics.push(makeTopic({ id: 100, title: 'Sujet test', isPrivate: 0 }));
  });

  it('suit les conventions CreatePostUseCase : post sans auteur, last post, mark as read, evenement PostCreated', async () => {
    const topic = forum.topics[0];
    const post = await createCardGamePost(forum.asRepository(), eventBus, {
      topic,
      campaignId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      content: '<div>contenu</div>',
    });

    assert.equal(post.id, 1);
    assert.equal(forum.posts.length, 1);
    assert.equal(forum.posts[0].userId, null, 'post générique sans auteur');
    assert.equal(forum.posts[0].persoId, null);
    assert.equal(forum.posts[0].topicId, 100);
    assert.equal(forum.posts[0].content, '<div>contenu</div>');
    assert.ok(forum.calls.includes('updateTopicLastPost:100:1'));
    assert.ok(forum.calls.includes(`markTopicAsRead:100:${PLAYER_ID}:1`));
    assert.ok(!forum.calls.includes('deleteDraft'), 'ne doit pas supprimer le brouillon de l utilisateur');

    assert.equal(eventBus.published.length, 1);
    const event = eventBus.published[0];
    assert.deepEqual(event, {
      name: 'PostCreated',
      postId: 1,
      topicId: 100,
      campagneId: CAMPAIGN_ID,
      userId: PLAYER_ID,
      topicTitle: 'Sujet test',
      isPrivate: 0,
    });
  });

  it("propage le bon campagneId dans l'evenement PostCreated (notifications et WebSocket)", async () => {
    const topic = forum.topics[0];
    await createCardGamePost(forum.asRepository(), eventBus, {
      topic,
      campaignId: CAMPAIGN_ID,
      userId: MJ_ID,
      content: '<div>pioche</div>',
    });

    const event = eventBus.published[0];
    assert.equal(event.name, 'PostCreated');
    if (event.name === 'PostCreated') {
      assert.equal(event.campagneId, CAMPAIGN_ID, 'campagneId renseigne et non null');
      assert.equal(event.userId, MJ_ID, "l acteur est l utilisateur de l evenement");
      assert.equal(event.topicId, 100);
      assert.equal(event.postId, 1);
    }
  });

  it('echoue si le post cree est introuvable', async () => {
    const topic = forum.topics[0];
    forum.getPostById = async () => null;
    await assert.rejects(
      () =>
        createCardGamePost(forum.asRepository(), eventBus, {
          topic,
          campaignId: CAMPAIGN_ID,
          userId: PLAYER_ID,
          content: '<div>pioche</div>',
        }),
      /Erreur lors de la récupération/
    );
  });
});
