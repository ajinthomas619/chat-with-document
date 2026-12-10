import { Pool, type PoolClient, type QueryResult } from "pg";
import { PostgresUserRunner, type IScopedDbClient, type IUserTransactionRunner } from "./with-user.js";

export type SqlParam =
  | string
  | number
  | boolean
  | null
  | Array<string | null>
  | Array<number | null>;

export interface IDatabaseHealthChecker {
  checkHealth(): Promise<boolean>;
  close(): Promise<void>;
}

export class PostgresPool implements IDatabaseHealthChecker, IUserTransactionRunner {
  private readonly pool: Pool;
  private readonly userRunner: PostgresUserRunner;

  public constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });
    this.userRunner = new PostgresUserRunner(this.pool);
  }

  public async querySystem<TRow extends object>(
    sql: string,
    params: ReadonlyArray<SqlParam> = []
  ): Promise<TRow[]> {
    const result: QueryResult<TRow> = await this.pool.query<TRow>(sql, [...params]);
    return result.rows;
  }

  public async withSystemTransaction<TResult>(
    fn: (client: PoolClient) => Promise<TResult>
  ): Promise<TResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async withUser<TResult>(
    userId: string,
    fn: (client: IScopedDbClient) => Promise<TResult>
  ): Promise<TResult> {
    return this.userRunner.withUser(userId, fn);
  }

  public async checkHealth(): Promise<boolean> {
    const rows = await this.querySystem<{ ok: number }>("SELECT 1 AS ok");
    return rows.length === 1 && rows[0]?.ok === 1;
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
