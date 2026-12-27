import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { execute, pool, query, queryOne } from '../db/mysql.js';
import {
  Feedback,
  FeedbackComment,
  FeedbackStatus,
  FeedbackTag,
  RawFeedbackAssignmentRow,
  RawFeedbackCommentRow,
  RawFeedbackRow,
  RawFeedbackTagRow,
} from '../types/index.js';

export interface CreateFeedbackRepositoryInput {
  userId: number;
  title: string;
  description: string;
  tags: string[];
}

export interface UpdateFeedbackRepositoryInput extends CreateFeedbackRepositoryInput {
  id: number;
}

export interface UpdateFeedbackStatusRepositoryInput {
  id: number;
  userId: number;
  status: FeedbackStatus;
}

export interface CreateFeedbackCommentRepositoryInput {
  feedbackId: number;
  userId: number;
  content: string;
}

export interface IFeedbackRepository {
  findAll(userId: number): Promise<Feedback[]>;
  findById(id: number, userId: number): Promise<Feedback | null>;
  create(input: CreateFeedbackRepositoryInput): Promise<Feedback>;
  update(input: UpdateFeedbackRepositoryInput): Promise<Feedback | null>;
  updateStatus(input: UpdateFeedbackStatusRepositoryInput): Promise<Feedback | null>;
  addVote(feedbackId: number, userId: number): Promise<boolean>;
  findComments(feedbackId: number): Promise<FeedbackComment[]>;
  createComment(input: CreateFeedbackCommentRepositoryInput): Promise<FeedbackComment>;
  listTags(): Promise<FeedbackTag[]>;
  setQuickAccessTags(tagIds: number[]): Promise<void>;
}

function formatDate(value: Date | string): string {
  if (typeof value === 'string') return value;
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ` +
    `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
}

export function mapFeedbackRow(row: RawFeedbackRow): Feedback {
  return {
    id: Number(row.id),
    title: row.title,
    description: row.content,
    status: row.status,
    createdAt: formatDate(row.create_date),
    authorId: Number(row.user_id),
    authorUsername: row.author_username,
    authorAvatar: row.author_avatar || '',
    authorProfil: Number(row.author_profil),
    tags: [],
    votesCount: Number(row.vote_count),
    hasVoted: Boolean(Number(row.has_voted)),
  };
}

export function mapFeedbackCommentRow(row: RawFeedbackCommentRow): FeedbackComment {
  return {
    id: Number(row.id),
    feedbackId: Number(row.feedback_id),
    content: row.content,
    createdAt: formatDate(row.create_date),
    authorId: Number(row.user_id),
    authorUsername: row.author_username,
    authorAvatar: row.author_avatar || '',
    authorProfil: Number(row.author_profil),
  };
}

function mapTagRow(row: RawFeedbackTagRow): FeedbackTag {
  return {
    id: Number(row.id),
    name: row.name,
    isQuickAccess: Boolean(Number(row.is_quick_access)),
  };
}

const FEEDBACK_SELECT = `
  SELECT
    f.id, f.title, f.content, f.status, f.user_id, f.create_date,
    u.username AS author_username, u.avatar AS author_avatar, u.profil AS author_profil,
    (SELECT COUNT(*) FROM feedback_vote fv WHERE fv.feedback_id = f.id) AS vote_count,
    EXISTS(
      SELECT 1 FROM feedback_vote fv
      WHERE fv.feedback_id = f.id AND fv.user_id = ?
    ) AS has_voted
  FROM feedback f
  INNER JOIN user u ON u.id = f.user_id
`;

const FEEDBACK_COMMENT_SELECT = `
  SELECT
    c.id, c.feedback_id, c.content, c.user_id, c.create_date,
    u.username AS author_username, u.avatar AS author_avatar, u.profil AS author_profil
  FROM feedback_comment c
  INNER JOIN user u ON u.id = c.user_id
`;

export class MysqlFeedbackRepository implements IFeedbackRepository {
  async findAll(userId: number): Promise<Feedback[]> {
    const rows = await query<RawFeedbackRow>(
      `${FEEDBACK_SELECT} ORDER BY f.create_date DESC, f.id DESC`,
      [userId]
    );
    return this.attachTags(rows.map(mapFeedbackRow));
  }

  async findById(id: number, userId: number): Promise<Feedback | null> {
    const row = await queryOne<RawFeedbackRow>(
      `${FEEDBACK_SELECT} WHERE f.id = ? LIMIT 1`,
      [userId, id]
    );
    if (!row) return null;
    const feedbacks = await this.attachTags([mapFeedbackRow(row)]);
    return feedbacks[0] || null;
  }

  async create(input: CreateFeedbackRepositoryInput): Promise<Feedback> {
    const connection = await pool.getConnection();
    let feedbackId = 0;
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO feedback (title, content, status, user_id)
         VALUES (?, ?, 'nouveau', ?)`,
        [input.title, input.description, input.userId]
      );
      feedbackId = result.insertId;
      const tagIds = await this.resolveTagIds(connection, input.tags);
      await this.assignTags(connection, feedbackId, tagIds);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const created = await this.findById(feedbackId, input.userId);
    if (!created) throw new Error('Feedback créé introuvable');
    return created;
  }

  async update(input: UpdateFeedbackRepositoryInput): Promise<Feedback | null> {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [existing] = await connection.execute<RowDataPacket[]>(
        'SELECT id FROM feedback WHERE id = ? FOR UPDATE',
        [input.id]
      );
      if (existing.length === 0) {
        await connection.rollback();
        return null;
      }

      await connection.execute(
        'UPDATE feedback SET title = ?, content = ? WHERE id = ?',
        [input.title, input.description, input.id]
      );
      await connection.execute('DELETE FROM feedback_tag_assignment WHERE feedback_id = ?', [input.id]);
      const tagIds = await this.resolveTagIds(connection, input.tags);
      await this.assignTags(connection, input.id, tagIds);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    return this.findById(input.id, input.userId);
  }

  async updateStatus(input: UpdateFeedbackStatusRepositoryInput): Promise<Feedback | null> {
    await execute('UPDATE feedback SET status = ? WHERE id = ?', [input.status, input.id]);
    return this.findById(input.id, input.userId);
  }

  async addVote(feedbackId: number, userId: number): Promise<boolean> {
    const result = await execute(
      'INSERT IGNORE INTO feedback_vote (feedback_id, user_id) VALUES (?, ?)',
      [feedbackId, userId]
    );
    return result.affectedRows === 1;
  }

  async findComments(feedbackId: number): Promise<FeedbackComment[]> {
    const rows = await query<RawFeedbackCommentRow>(
      `${FEEDBACK_COMMENT_SELECT}
       WHERE c.feedback_id = ?
       ORDER BY c.create_date ASC, c.id ASC`,
      [feedbackId]
    );
    return rows.map(mapFeedbackCommentRow);
  }

  async createComment(input: CreateFeedbackCommentRepositoryInput): Promise<FeedbackComment> {
    const result = await execute(
      'INSERT INTO feedback_comment (feedback_id, user_id, content) VALUES (?, ?, ?)',
      [input.feedbackId, input.userId, input.content]
    );
    const row = await queryOne<RawFeedbackCommentRow>(
      `${FEEDBACK_COMMENT_SELECT} WHERE c.id = ? LIMIT 1`,
      [result.insertId]
    );
    if (!row) throw new Error('Commentaire créé introuvable');
    return mapFeedbackCommentRow(row);
  }

  async listTags(): Promise<FeedbackTag[]> {
    const rows = await query<RawFeedbackTagRow>(
      `SELECT id, name, is_quick_access
       FROM feedback_tag
       ORDER BY is_quick_access DESC, name ASC`
    );
    return rows.map(mapTagRow);
  }

  async setQuickAccessTags(tagIds: number[]): Promise<void> {
    if (tagIds.length === 0) {
      await execute('UPDATE feedback_tag SET is_quick_access = 0');
      return;
    }
    const placeholders = tagIds.map(() => '?').join(', ');
    await execute(
      `UPDATE feedback_tag
       SET is_quick_access = CASE WHEN id IN (${placeholders}) THEN 1 ELSE 0 END`,
      tagIds
    );
  }

  private async attachTags(feedbacks: Feedback[]): Promise<Feedback[]> {
    if (feedbacks.length === 0) return feedbacks;
    const ids = feedbacks.map((feedback) => feedback.id);
    const placeholders = ids.map(() => '?').join(', ');
    const rows = await query<RawFeedbackAssignmentRow>(
      `SELECT a.feedback_id, t.id, t.name, t.is_quick_access
       FROM feedback_tag_assignment a
       INNER JOIN feedback_tag t ON t.id = a.tag_id
       WHERE a.feedback_id IN (${placeholders})
       ORDER BY t.name ASC`,
      ids
    );

    const tagsByFeedback = new Map<number, FeedbackTag[]>();
    for (const row of rows) {
      const tags = tagsByFeedback.get(Number(row.feedback_id)) || [];
      tags.push(mapTagRow(row));
      tagsByFeedback.set(Number(row.feedback_id), tags);
    }
    return feedbacks.map((feedback) => ({
      ...feedback,
      tags: tagsByFeedback.get(feedback.id) || [],
    }));
  }

  private async resolveTagIds(connection: PoolConnection, names: string[]): Promise<number[]> {
    const ids: number[] = [];
    for (const name of names) {
      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO feedback_tag (name) VALUES (?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [name]
      );
      ids.push(Number(result.insertId));
    }
    return ids;
  }

  private async assignTags(connection: PoolConnection, feedbackId: number, tagIds: number[]): Promise<void> {
    for (const tagId of tagIds) {
      await connection.execute(
        'INSERT IGNORE INTO feedback_tag_assignment (feedback_id, tag_id) VALUES (?, ?)',
        [feedbackId, tagId]
      );
    }
  }
}

export const feedbackRepository = new MysqlFeedbackRepository();
