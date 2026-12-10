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
  SESSION_COOKIE_NAME: z.string().min(1).default("vl_session"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26214400),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  CHAT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  CHAT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2500),
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  WORKER_SWEEP_EVERY_TICKS: z.coerce.number().int().positive().default(24),
  MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.35),
  RAG_TOP_K: z.coerce.number().int().positive().default(8),
  RAG_RRF_K: z.coerce.number().int().positive().default(60),
  DEFAULT_CHAT_TITLE: z.string().min(1).default("New Conversation"),
  EMBEDDING_PROVIDER: z.enum(["fallback", "openai", "gemini"]).default("fallback"),
  LLM_PROVIDER: z.enum(["fallback", "anthropic", "gemini"]).default("fallback"),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_EMBEDDINGS_URL: z
    .string()
    .url()
    .default("https://api.openai.com/v1/embeddings"),
  EMBEDDING_MODEL: z.string().min(1).default("text-embedding-3-small"),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(1536),
  ANTHROPIC_API_KEY: z.string().default(""),
  ANTHROPIC_MESSAGES_URL: z
    .string()
    .url()
    .default("https://api.anthropic.com/v1/messages"),
  ANTHROPIC_VERSION: z.string().min(1).default("2023-06-01"),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_API_BASE_URL: z
    .string()
    .url()
    .default("https://generativelanguage.googleapis.com/v1beta"),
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
