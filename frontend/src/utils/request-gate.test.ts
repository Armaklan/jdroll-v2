import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRequestGate,
  beginRequest,
  isCurrentRequest,
} from './request-gate';

/**
 * Tests du « request gate » anti-réponses obsolètes :
 * une réponse/erreur/finally ne doit être appliquée que si elle appartient
 * à la requête la plus récente ET à la campagne courante.
 */
describe('request-gate', () => {
  it('crée un gate initial pour une campagne', () => {
    const gate = createRequestGate(7);
    assert.deepStrictEqual(gate, { campaignId: 7, requestId: 0 });
  });

  it('incrémente le request id à chaque requête sur la même campagne', () => {
    let gate = createRequestGate(7);
    const first = beginRequest(gate, 7);
    assert.strictEqual(first.requestId, 1);
    assert.strictEqual(first.campaignChanged, false);
    gate = first.state;
    const second = beginRequest(gate, 7);
    assert.strictEqual(second.requestId, 2);
    assert.strictEqual(second.campaignChanged, false);
  });

  it('signale le changement de campagne et invalide les requêtes en vol', () => {
    let gate = createRequestGate(7);
    const reqA = beginRequest(gate, 7);
    gate = reqA.state;

    // Changement de campagne pendant que la requête A est en vol
    const reqB = beginRequest(gate, 9);
    assert.strictEqual(reqB.campaignChanged, true);
    gate = reqB.state;

    // La réponse de A ne doit plus être appliquée
    assert.strictEqual(isCurrentRequest(gate, 7, reqA.requestId), false);
    // Ni même avec le bon request id mais la mauvaise campagne
    assert.strictEqual(isCurrentRequest(gate, 7, reqB.requestId), false);
    // La requête B est courante
    assert.strictEqual(isCurrentRequest(gate, 9, reqB.requestId), true);
  });

  it('ignore une réponse plus ancienne sur la même campagne', () => {
    let gate = createRequestGate(7);
    const req1 = beginRequest(gate, 7);
    gate = req1.state;
    const req2 = beginRequest(gate, 7);
    gate = req2.state;

    assert.strictEqual(isCurrentRequest(gate, 7, req1.requestId), false);
    assert.strictEqual(isCurrentRequest(gate, 7, req2.requestId), true);
  });

  it('gère une succession de campagnes A → B → A', () => {
    let gate = createRequestGate(1);
    const a1 = beginRequest(gate, 1);
    gate = a1.state;
    const b1 = beginRequest(gate, 2);
    gate = b1.state;
    const a2 = beginRequest(gate, 1);
    gate = a2.state;

    assert.strictEqual(a2.campaignChanged, true);
    assert.strictEqual(isCurrentRequest(gate, 1, a1.requestId), false);
    assert.strictEqual(isCurrentRequest(gate, 2, b1.requestId), false);
    assert.strictEqual(isCurrentRequest(gate, 1, a2.requestId), true);
  });
});
