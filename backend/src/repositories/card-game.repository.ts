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
 * Repository du Jeu de cartes : une ligne `card_game` par campagne configurée,
 * l'état complet (cartes, pioche, défausse, mains, historique) étant persisté
 * en JSON dans la colonne `state`, avec version optimiste.
 */

export interface RawCardGameRow {
  id: number;
  campagne_id: number;
  deck_type: CardDeckType;
  players_hand_enabled: number;
  players_hand_public: number;
  mj_hand_enabled: number;
  mj_hand_public: number;
  state: string;
  version: number;
}

export function mapCardGameRow(row: RawCardGameRow): CardGameRecord {
  const state = JSON.parse(row.state) as CardGameState;
  return {
    id: Number(row.id),
    campaignId: Number(row.campagne_id),
    deckType: row.deck_type,
    settings: {
      playersHandEnabled: Boolean(Number(row.players_hand_enabled)),
      playersHandPublic: Boolean(Number(row.players_hand_public)),
      mjHandEnabled: Boolean(Number(row.mj_hand_enabled)),
      mjHandPublic: Boolean(Number(row.mj_hand_public)),
    },
    // Les decks standard persistés avant l'introduction des images locales
    // (imageUrl null) sont hydratés à la lecture, sans migration SQL.
    state: hydrateStandardCardImages(row.deck_type, state),
    version: Number(row.version),
  };
}

export interface CreateCardGameData {
  campaignId: number;
  deckType: CardDeckType;
  settings: CardGameSettings;
  state: CardGameState;
}

export interface UpdateCardGameData {
  deckType?: CardDeckType;
  settings?: CardGameSettings;
  state?: CardGameState;
}

export interface ICardGameRepository {
  findByCampaignId(campaignId: number): Promise<CardGameRecord | null>;
  create(data: CreateCardGameData): Promise<CardGameRecord>;
  /**
   * Mise à jour avec verrou optimiste : échoue avec CardGameConflictError
   * si la version attendue ne correspond plus à la version persistée.
   */
  update(id: number, data: UpdateCardGameData, expectedVersion: number): Promise<CardGameRecord>;
  deleteByCampaignId(campaignId: number): Promise<void>;
}

const SELECT_COLUMNS = `
  id,
  campagne_id,
  deck_type,
  players_hand_enabled,
  players_hand_public,
  mj_hand_enabled,
  mj_hand_public,
  state,
  version
`;

export class MysqlCardGameRepository implements ICardGameRepository {
  async findByCampaignId(campaignId: number): Promise<CardGameRecord | null> {
    const row = await queryOne<RawCardGameRow>(
      `SELECT ${SELECT_COLUMNS} FROM card_game WHERE campagne_id = ? LIMIT 1`,
      [campaignId]
    );
    return row ? mapCardGameRow(row) : null;
  }

  async create(data: CreateCardGameData): Promise<CardGameRecord> {
    await execute(
      `INSERT INTO card_game (
        campagne_id, deck_type,
        players_hand_enabled, players_hand_public, mj_hand_enabled, mj_hand_public,
        state, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        data.campaignId,
        data.deckType,
        data.settings.playersHandEnabled ? 1 : 0,
        data.settings.playersHandPublic ? 1 : 0,
        data.settings.mjHandEnabled ? 1 : 0,
        data.settings.mjHandPublic ? 1 : 0,
        JSON.stringify(data.state),
      ]
    );
    const record = await this.findByCampaignId(data.campaignId);
    if (!record) {
      throw new Error('Erreur lors de la création du jeu de cartes');
    }
    return record;
  }

  async update(id: number, data: UpdateCardGameData, expectedVersion: number): Promise<CardGameRecord> {
    const fields: string[] = [];
    const params: any[] = [];

    if (data.deckType !== undefined) {
      fields.push('deck_type = ?');
      params.push(data.deckType);
    }
    if (data.settings !== undefined) {
      fields.push('players_hand_enabled = ?', 'players_hand_public = ?', 'mj_hand_enabled = ?', 'mj_hand_public = ?');
      params.push(
        data.settings.playersHandEnabled ? 1 : 0,
        data.settings.playersHandPublic ? 1 : 0,
        data.settings.mjHandEnabled ? 1 : 0,
        data.settings.mjHandPublic ? 1 : 0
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

  async deleteByCampaignId(campaignId: number): Promise<void> {
    await execute('DELETE FROM card_game WHERE campagne_id = ?', [campaignId]);
  }
}

export const cardGameRepository: ICardGameRepository = new MysqlCardGameRepository();
