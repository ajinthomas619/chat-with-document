import type { Pool, PoolClient, QueryResult } from "pg";
import type { SqlParam } from "./pool.js";

export interface IScopedDbClient {
  query<TRow extends object>(
    sql: string,
    params?: ReadonlyArray<SqlParam>
  ): Promise<TRow[]>;
}

export interface IUserTransactionRunner {
  withUser<TResult>(
    userId: string,
    fn: (client: IScopedDbClient) => Promise<TResult>
  ): Promise<TResult>;
}

class ScopedPoolClient implements IScopedDbClient {
  public constructor(private readonly client: PoolClient) {}

  public async query<TRow extends object>(
    sql: string,
    params: ReadonlyArray<SqlParam> = []
  ): Promise<TRow[]> {
    const result: QueryResult<TRow> = await this.client.query<TRow>(sql, [...params]);
    return result.rows;
  }
}

export class PostgresUserRunner implements IUserTransactionRunner {
  public constructor(private readonly pool: Pool) {}

  public async withUser<TResult>(
    userId: string,
    fn: (client: IScopedDbClient) => Promise<TResult>
  ): Promise<TResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
      const result = await fn(new ScopedPoolClient(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
