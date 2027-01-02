import type {
  CreateCardGameData,
  ICardGameRepository,
  UpdateCardGameData,
} from '../../src/repositories/card-game.repository.js';
import { CardGameConflictError } from '../../src/errors/domain.errors.js';
import type {
  CardGameRecord,
  CardGameSettings,
  CardGameState,
} from '../../src/types/card-game.js';

function deepCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function makeSettings(overrides: Partial<CardGameSettings> = {}): CardGameSettings {
  return {
    playersHandEnabled: true,
    playersHandPublic: false,
    mjHandEnabled: true,
    mjHandPublic: false,
    ...overrides,
  };
}

export function makeCardGameState(overrides: Partial<CardGameState> = {}): CardGameState {
  return {
    cards: [
      { id: 'c1', label: 'Carte 1', imageUrl: null },
      { id: 'c2', label: 'Carte 2', imageUrl: null },
      { id: 'c3', label: 'Carte 3', imageUrl: null },
    ],
    drawPile: ['c1', 'c2', 'c3'],
    discardPile: [],
    hands: {},
    handRoles: {},
    plays: [],
    nextPlayId: 1,
    ...overrides,
  };
}

export function makeCardGameRecord(overrides: Partial<CardGameRecord> = {}): CardGameRecord {
  const id = overrides.id ?? 1;
  return {
    id,
    name: `Sans nom ${id}`,
    campaignId: 10,
    deckType: '32',
    settings: makeSettings(),
    state: makeCardGameState(),
    version: 1,
    ...overrides,
  };
}

/** Implémentation en mémoire avec copie profonde et verrou optimiste par deck. */
export class InMemoryCardGameRepository implements ICardGameRepository {
  records: CardGameRecord[] = [];
  deletedCampaignIds: number[] = [];
  private nextId = 1;

  constructor(initial: CardGameRecord[] = []) {
    this.records = initial.map((record) => deepCopy(record));
    this.nextId = Math.max(0, ...this.records.map((record) => record.id)) + 1;
  }

  async findAllByCampaignId(campaignId: number): Promise<CardGameRecord[]> {
    return this.records
      .filter((item) => item.campaignId === campaignId)
      .sort((a, b) => a.id - b.id)
      .map(deepCopy);
  }

  async findByCampaignId(campaignId: number): Promise<CardGameRecord | null> {
    const records = await this.findAllByCampaignId(campaignId);
    return records[0] ?? null;
  }

  async findById(id: number, campaignId: number): Promise<CardGameRecord | null> {
    const record = this.records.find((item) => item.id === id && item.campaignId === campaignId);
    return record ? deepCopy(record) : null;
  }

  async create(data: CreateCardGameData): Promise<CardGameRecord> {
    const id = this.nextId++;
    const record: CardGameRecord = {
      id,
      name: data.name?.trim() || `Sans nom ${id}`,
      campaignId: data.campaignId,
      deckType: data.deckType,
      settings: deepCopy(data.settings),
      state: deepCopy(data.state),
      version: 1,
    };
    this.records.push(record);
    return deepCopy(record);
  }

  async update(id: number, data: UpdateCardGameData, expectedVersion: number): Promise<CardGameRecord> {
    const record = this.records.find((item) => item.id === id);
    if (!record || record.version !== expectedVersion) {
      throw new CardGameConflictError();
    }
    if (data.name !== undefined) {
      record.name = data.name;
    }
    if (data.deckType !== undefined) {
      record.deckType = data.deckType;
    }
    if (data.settings !== undefined) {
      record.settings = deepCopy(data.settings);
    }
    if (data.state !== undefined) {
      record.state = deepCopy(data.state);
    }
    record.version += 1;
    return deepCopy(record);
  }

  async deleteById(id: number, campaignId: number): Promise<void> {
    this.records = this.records.filter((item) => !(item.id === id && item.campaignId === campaignId));
  }

  async deleteByCampaignId(campaignId: number): Promise<void> {
    this.deletedCampaignIds.push(campaignId);
    this.records = this.records.filter((item) => item.campaignId !== campaignId);
  }
}
