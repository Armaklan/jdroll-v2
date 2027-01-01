import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canUserReadTopic } from './topic-access.service.js';
import { IForumRepository } from '../repositories/forum.repository.js';
import { RawTopicDetail } from '../types/index.js';

const campaignPrivateTopic = {
  id: 301,
  isPrivate: 1,
  campagneId: 1,
} as RawTopicDetail;

const generalPrivateTopic = {
  id: 302,
  isPrivate: 1,
  campagneId: null,
} as RawTopicDetail;

function makeForumRepo({
  isMj = false,
  canRead = true,
  isParticipant = false,
  isObserver = false,
} = {}): IForumRepository {
  return {
    userHasMjRights: async () => isMj,
    isUserTopicCanRead: async () => canRead,
    isUserCampaignParticipant: async () => isParticipant,
    isUserCampaignObserver: async () => isObserver,
  } as unknown as IForumRepository;
}

describe('canUserReadTopic', () => {
  it('refuse un ancien participant même s il est encore dans can_read', async () => {
    const canRead = await canUserReadTopic(makeForumRepo(), campaignPrivateTopic, 2);

    assert.equal(canRead, false);
  });

  it('autorise un participant actif associé au sujet privé', async () => {
    const canRead = await canUserReadTopic(
      makeForumRepo({ isParticipant: true }),
      campaignPrivateTopic,
      2
    );

    assert.equal(canRead, true);
  });

  it('autorise un observateur associé au sujet privé', async () => {
    const canRead = await canUserReadTopic(
      makeForumRepo({ isObserver: true }),
      campaignPrivateTopic,
      2
    );

    assert.equal(canRead, true);
  });

  it('exige toujours can_read pour un participant ou un observateur', async () => {
    const participantRead = await canUserReadTopic(
      makeForumRepo({ canRead: false, isParticipant: true }),
      campaignPrivateTopic,
      2
    );
    const observerRead = await canUserReadTopic(
      makeForumRepo({ canRead: false, isObserver: true }),
      campaignPrivateTopic,
      2
    );

    assert.equal(participantRead, false);
    assert.equal(observerRead, false);
  });

  it('conserve l accès du MJ sans inscription dans can_read', async () => {
    const canRead = await canUserReadTopic(
      makeForumRepo({ isMj: true, canRead: false }),
      campaignPrivateTopic,
      1
    );

    assert.equal(canRead, true);
  });

  it('conserve l accès can_read du forum général sans rôle de campagne', async () => {
    const canRead = await canUserReadTopic(makeForumRepo(), generalPrivateTopic, 2);

    assert.equal(canRead, true);
  });

  it('laisse les sujets non privés accessibles comme auparavant', async () => {
    const publicTopic = { ...campaignPrivateTopic, isPrivate: 0 };
    const canRead = await canUserReadTopic(makeForumRepo({ canRead: false }), publicTopic, undefined);

    assert.equal(canRead, true);
  });
});
