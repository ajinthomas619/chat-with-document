import type { UserDto } from "@virallens/shared";
import type { PostgresPool } from "../db/pool.js";

export interface IUserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

export interface ISessionLookupRow {
  session_id: string;
  user_id: string;
  email: string;
  user_created_at: Date;
  expires_at: Date;
}

export function mapUserDto(row: Pick<IUserRow, "id" | "email" | "created_at">): UserDto {
  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at.toISOString()
  };
}

export class AuthRepository {
  public constructor(private readonly db: PostgresPool) {}

  public async findUserByEmail(email: string): Promise<IUserRow | null> {
    const rows = await this.db.querySystem<IUserRow>(
      `SELECT id, email, password_hash, created_at
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email]
    );
    return rows[0] ?? null;
  }

  public async createUser(email: string, passwordHash: string): Promise<IUserRow> {
    const rows = await this.db.querySystem<IUserRow>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email, password_hash, created_at`,
      [email, passwordHash]
    );
    const created = rows[0];
    if (!created) {
      throw new Error("Failed to create user");
    }
    return created;
  }

  public async createSession(
    sessionIdHash: string,
    userId: string,
    expiresAt: Date
  ): Promise<void> {
    await this.db.withUser(userId, async (client) => {
      await client.query(
        `INSERT INTO sessions (id, user_id, expires_at)
         VALUES ($1, $2, $3)`,
        [sessionIdHash, userId, expiresAt.toISOString()]
      );
    });
  }

  public async findValidSession(sessionIdHash: string): Promise<ISessionLookupRow | null> {
    const rows = await this.db.querySystem<ISessionLookupRow>(
      `SELECT session_id, user_id, email, user_created_at, expires_at
       FROM lookup_valid_session($1)`,
      [sessionIdHash]
    );
    return rows[0] ?? null;
  }

  public async extendSession(
    userId: string,
    sessionIdHash: string,
    newExpiresAt: Date
  ): Promise<void> {
    await this.db.withUser(userId, async (client) => {
      await client.query(
        `UPDATE sessions
         SET expires_at = $3
         WHERE id = $1 AND user_id = $2`,
        [sessionIdHash, userId, newExpiresAt.toISOString()]
      );
    });
  }

  public async deleteSession(userId: string, sessionIdHash: string): Promise<void> {
    await this.db.withUser(userId, async (client) => {
      await client.query(
        `DELETE FROM sessions WHERE id = $1 AND user_id = $2`,
        [sessionIdHash, userId]
      );
    });
  }

  public async deleteSessionByHash(sessionIdHash: string): Promise<void> {
    await this.db.querySystem(`SELECT revoke_session_by_hash($1)`, [sessionIdHash]);
  }

  public async pruneExpiredSessions(userId: string): Promise<void> {
    await this.db.withUser(userId, async (client) => {
      await client.query(
        `DELETE FROM sessions WHERE user_id = $1 AND expires_at <= NOW()`,
        [userId]
      );
    });
  }

  public async deleteAccountAndCollectStorageKeys(userId: string): Promise<string[]> {
    return this.db.withSystemTransaction(async (client) => {
      await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
      const storageRes = await client.query<{ storage_key: string }>(
        `SELECT storage_key
         FROM document_versions
         WHERE user_id = $1 AND storage_key IS NOT NULL`,
        [userId]
      );
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
      return storageRes.rows.map((r) => r.storage_key);
    });
  }
}
