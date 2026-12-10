import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://app_user:app_user_dev_password@localhost:5432/virallens_docs"),
  MIGRATION_DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://virallens:virallens_dev_password@localhost:5432/virallens_docs"),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  STORAGE_DIR: z.string().min(1).default("/data/uploads"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.35),
  OPENAI_API_KEY: z.string().default(""),
  EMBEDDING_MODEL: z.string().min(1).default("text-embedding-3-small"),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(1536),
  ANTHROPIC_API_KEY: z.string().default(""),
  LLM_MODEL: z.string().min(1).default("claude-3-5-sonnet-latest"),
  PDF_VISION_FALLBACK: z
    .string()
    .transform((val) => val === "true")
    .default("false")
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment variables: ${details}`);
  }
  return parsed.data;
}

export const ENV: AppEnv = loadEnv();
