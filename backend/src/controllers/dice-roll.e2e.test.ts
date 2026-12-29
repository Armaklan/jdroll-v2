import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { CampaignController } from './campaign.controller.js';
import { RollDiceTowerUseCase } from '../usecases/campaign/roll-dice-tower.usecase.js';

function createFiniteSequenceRng(sequence: number[]) {
  let index = 0;
  return {
    rng: () => {
      if (index >= sequence.length) {
        throw new Error('Trop de tirages pour la séquence déterministe');
      }
      return sequence[index++];
    },
    getCalls: () => index,
  };
}

async function postDiceFormula(formula: string, sequence: number[]) {
  const { rng, getCalls } = createFiniteSequenceRng(sequence);
  const rolls: any[] = [];
  const campaignRepo = {
    findById: async () => ({ id: 10 }),
  } as any;
  const forumRepo = {
    userHasMjRights: async () => true,
    isUserCampaignParticipant: async () => true,
  } as any;
  const dicerRepo = {
    createRoll: async (data: any) => {
      const id = rolls.length + 1;
      rolls.push({ id, ...data });
      return id;
    },
    getRollWithUserById: async (id: number) => ({
      ...rolls.find((roll) => roll.id === id),
      username: 'MJ_Test',
      userAvatar: null,
    }),
  } as any;
  const eventBus = { publish: async () => {} } as any;
  const rollDiceTowerUseCase = new RollDiceTowerUseCase(
    campaignRepo,
    forumRepo,
    dicerRepo,
    rng,
    eventBus
  );
  const controller = new CampaignController(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    rollDiceTowerUseCase
  );
  const app = Fastify({ logger: false });
  app.decorateRequest('user', null);
  app.decorate('authenticate', async (request: any) => {
    request.user = { id: 1, profil: 0 };
  });
  await app.register(async (instance) => {
    controller.registerRoutes(instance as never);
  });
  await app.ready();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/campaigns/10/dice-rolls',
      payload: { formula },
    });
    return {
      statusCode: response.statusCode,
      body: response.json(),
      calls: getCalls(),
    };
  } finally {
    await app.close();
  }
}

describe('E2E HTTP des dés explosifs', () => {
  it('accepte 1d10e et plafonne l’explosion à une relance', async () => {
    const result = await postDiceFormula('1d10e', [0.99, 0.99]);

    assert.strictEqual(result.statusCode, 201);
    assert.strictEqual(result.body.evaluation.total, 20);
    assert.deepStrictEqual(
      result.body.evaluation.terms[0].dice.map((die: any) => die.value),
      [10, 10]
    );
    assert.strictEqual(result.calls, 2);
  });

  it('accepte 1d10E et répète l’explosion jusqu’à un résultat non maximal', async () => {
    const result = await postDiceFormula('1d10E', [0.99, 0.99, 0.2]);

    assert.strictEqual(result.statusCode, 201);
    assert.strictEqual(result.body.evaluation.total, 23);
    assert.deepStrictEqual(
      result.body.evaluation.terms[0].dice.map((die: any) => die.value),
      [10, 10, 3]
    );
    assert.strictEqual(result.calls, 3);
  });
});
