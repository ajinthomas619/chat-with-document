import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { ENV } from "../config/env.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(currentDir, "../../migrations");

export async function runMigrations(connectionString: string): Promise<void> {
  const pool = new Pool({ connectionString });
  try {
    const entries = await fs.readdir(migrationsDir);
    const sqlFiles = entries.filter((name) => name.endsWith(".sql")).sort();

    for (const fileName of sqlFiles) {
      const fullPath = path.join(migrationsDir, fileName);
      const sql = await fs.readFile(fullPath, "utf-8");
      await pool.query(sql);
      console.log(`[migrate] Applied ${fileName}`);
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations(ENV.MIGRATION_DATABASE_URL)
    .then(() => {
      console.log("[migrate] All migrations complete");
      process.exit(0);
    })
    .catch((error: Error) => {
      console.error("[migrate] Migration failed:", error.message);
      process.exit(1);
    });
}
