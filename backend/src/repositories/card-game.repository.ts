import { query, queryOne, execute } from '../db/mysql.js';
import { CardGameConflictError } from '../errors/domain.errors.js';
import { hydrateStandardCardImages } from '../utils/card-catalog.js';
import type {
  CardDeckType,
  CardGameRecord,
  CardGameSettings,
  CardGameState,
} from '../types/card-game.js';

/**
 * Repository du Jeu de cartes : une ligne `card_game` par deck. L'état complet
 * (cartes, pioche, défausse, mains, historique) est persisté en JSON avec un
 * verrou optimiste propre à chaque deck.
 */

export interface RawCardGameRow {
  id: number;
  campagne_id: number;
  deck_type: CardDeckType;
  name?: string;
  players_hand_enabled: number;
  players_hand_public: number;
  mj_hand_enabled: number;
  mj_hand_public: number;
  hand_enabled?: number | null;
  is_private?: number;
  allowed_user_ids?: string | null;
  discard_enabled?: number | null;
  state: string;
  version: number;
}

function parseAllowedUserIds(value: string | null | undefined): number[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0))];
  } catch {
    // Fail closed : une ACL illisible n'accorde aucun accès supplémentaire.
    return [];
  }
}

export function mapCardGameRow(row: RawCardGameRow): CardGameRecord {
  const state = JSON.parse(row.state) as CardGameState;
  const settings: CardGameSettings = {
    playersHandEnabled: Boolean(Number(row.players_hand_enabled)),
    playersHandPublic: Boolean(Number(row.players_hand_public)),
    mjHandEnabled: Boolean(Number(row.mj_hand_enabled)),
    mjHandPublic: Boolean(Number(row.mj_hand_public)),
  };

  // Les colonnes optionnelles dans le type permettent de mapper aussi les
  // anciens rows de tests/intégrations. Sur une base migrée, elles sont toujours
  // sélectionnées et les défauts sont donc explicites dans la vue domaine.
  if (row.hand_enabled !== undefined && row.hand_enabled !== null) {
    settings.handEnabled = Boolean(Number(row.hand_enabled));
  }
  if (row.is_private !== undefined) {
    settings.isPrivate = Boolean(Number(row.is_private));
  }
  if (row.allowed_user_ids !== undefined) {
    settings.allowedUserIds = parseAllowedUserIds(row.allowed_user_ids);
  }
  if (row.discard_enabled !== undefined) {
    settings.discardEnabled = row.discard_enabled === null
      ? true
      : Boolean(Number(row.discard_enabled));
  }

  return {
    id: Number(row.id),
    name: typeof row.name === 'string' && row.name.trim().length > 0
      ? row.name.trim()
      : `Sans nom ${Number(row.id)}`,
    campaignId: Number(row.campagne_id),
    deckType: row.deck_type,
    settings,
    // Les decks standard persistés avant l'introduction des images locales
    // (imageUrl null) sont hydratés à la lecture, sans migration SQL.
    state: hydrateStandardCardImages(row.deck_type, state),
    version: Number(row.version),
  };
}

export interface CreateCardGameData {
  campaignId: number;
  name?: string;
  deckType: CardDeckType;
  settings: CardGameSettings;
  state: CardGameState;
}

export interface UpdateCardGameData {
  name?: string;
  deckType?: CardDeckType;
  settings?: CardGameSettings;
  state?: CardGameState;
}

export interface ICardGameRepository {
  findByCampaignId(campaignId: number): Promise<CardGameRecord | null>;
  findAllByCampaignId(campaignId: number): Promise<CardGameRecord[]>;
  findById(id: number, campaignId: number): Promise<CardGameRecord | null>;
  create(data: CreateCardGameData): Promise<CardGameRecord>;
  /** Mise à jour avec verrou optimiste sur la version du deck. */
  update(id: number, data: UpdateCardGameData, expectedVersion: number): Promise<CardGameRecord>;
  deleteById(id: number, campaignId: number): Promise<void>;
  deleteByCampaignId(campaignId: number): Promise<void>;
}

const SELECT_COLUMNS = `
  id,
  campagne_id,
  deck_type,
  name,
  players_hand_enabled,
  players_hand_public,
  mj_hand_enabled,
  mj_hand_public,
  hand_enabled,
  is_private,
  allowed_user_ids,
  discard_enabled,
  state,
  version
`;

function enabledForLegacyColumn(settings: CardGameSettings, isMj: boolean): boolean {
  return settings.handEnabled ?? (isMj ? settings.mjHandEnabled : settings.playersHandEnabled);
}

export class MysqlCardGameRepository implements ICardGameRepository {
  async findAllByCampaignId(campaignId: number): Promise<CardGameRecord[]> {
    const rows = await query<RawCardGameRow>(
      `SELECT ${SELECT_COLUMNS} FROM card_game WHERE campagne_id = ? ORDER BY id ASC`,
      [campaignId]
    );
    return rows.map(mapCardGameRow);
  }

  async findByCampaignId(campaignId: number): Promise<CardGameRecord | null> {
    const records = await this.findAllByCampaignId(campaignId);
    return records[0] ?? null;
  }

  async findById(id: number, campaignId: number): Promise<CardGameRecord | null> {
    const row = await queryOne<RawCardGameRow>(
      `SELECT ${SELECT_COLUMNS} FROM card_game WHERE id = ? AND campagne_id = ? LIMIT 1`,
      [id, campaignId]
    );
    return row ? mapCardGameRow(row) : null;
  }

  async create(data: CreateCardGameData): Promise<CardGameRecord> {
    const result = await execute(
      `INSERT INTO card_game (
        campagne_id, deck_type, name,
        players_hand_enabled, players_hand_public, mj_hand_enabled, mj_hand_public,
        hand_enabled, is_private, allowed_user_ids, discard_enabled,
        state, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        data.campaignId,
        data.deckType,
        data.name ?? '',
        enabledForLegacyColumn(data.settings, false) ? 1 : 0,
        data.settings.playersHandPublic ? 1 : 0,
        enabledForLegacyColumn(data.settings, true) ? 1 : 0,
        data.settings.mjHandPublic ? 1 : 0,
        data.settings.handEnabled === undefined ? null : data.settings.handEnabled ? 1 : 0,
        data.settings.isPrivate ? 1 : 0,
        JSON.stringify(data.settings.allowedUserIds ?? []),
        data.settings.discardEnabled === false ? 0 : 1,
        JSON.stringify(data.state),
      ]
    );
    const id = Number((result as { insertId?: number }).insertId);
    const record = id > 0 ? await this.findById(id, data.campaignId) : null;
    if (!record) {
      throw new Error('Erreur lors de la création du deck de cartes');
    }
    return record;
  }

  async update(id: number, data: UpdateCardGameData, expectedVersion: number): Promise<CardGameRecord> {
    const fields: string[] = [];
    const params: any[] = [];

    if (data.name !== undefined) {
      fields.push('name = ?');
      params.push(data.name);
    }
    if (data.deckType !== undefined) {
      fields.push('deck_type = ?');
      params.push(data.deckType);
    }
    if (data.settings !== undefined) {
      fields.push(
        'players_hand_enabled = ?',
        'players_hand_public = ?',
        'mj_hand_enabled = ?',
        'mj_hand_public = ?',
        'hand_enabled = ?',
        'is_private = ?',
        'allowed_user_ids = ?',
        'discard_enabled = ?'
      );
      params.push(
        enabledForLegacyColumn(data.settings, false) ? 1 : 0,
        data.settings.playersHandPublic ? 1 : 0,
        enabledForLegacyColumn(data.settings, true) ? 1 : 0,
        data.settings.mjHandPublic ? 1 : 0,
        data.settings.handEnabled === undefined ? null : data.settings.handEnabled ? 1 : 0,
        data.settings.isPrivate ? 1 : 0,
        JSON.stringify(data.settings.allowedUserIds ?? []),
        data.settings.discardEnabled === false ? 0 : 1
      );
    }
    if (data.state !== undefined) {
      fields.push('state = ?');
      params.push(JSON.stringify(data.state));
    }

    if (fields.length === 0) {
      const current = await queryOne<RawCardGameRow>(
        `SELECT ${SELECT_COLUMNS} FROM card_game WHERE id = ? LIMIT 1`,
        [id]
      );
      if (!current) {
        throw new CardGameConflictError();
      }
      return mapCardGameRow(current);
    }

    fields.push('version = version + 1');
    params.push(id, expectedVersion);

    const result = await execute(
      `UPDATE card_game SET ${fields.join(', ')} WHERE id = ? AND version = ?`,
      params
    );

    if (result.affectedRows === 0) {
      throw new CardGameConflictError();
    }

    const updated = await queryOne<RawCardGameRow>(
      `SELECT ${SELECT_COLUMNS} FROM card_game WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!updated) {
      throw new CardGameConflictError();
    }
    return mapCardGameRow(updated);
  }

  async deleteById(id: number, campaignId: number): Promise<void> {
    await execute('DELETE FROM card_game WHERE id = ? AND campagne_id = ?', [id, campaignId]);
  }

  async deleteByCampaignId(campaignId: number): Promise<void> {
    await execute('DELETE FROM card_game WHERE campagne_id = ?', [campaignId]);
  }
}

export const cardGameRepository: ICardGameRepository = new MysqlCardGameRepository();
