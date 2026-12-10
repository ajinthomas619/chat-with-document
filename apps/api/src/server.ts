import { createApp } from "./app.js";
import { ENV } from "./config/env.js";
import { AuthController } from "./controllers/auth.controller.js";
import { ChatController } from "./controllers/chat.controller.js";
import { DocumentController } from "./controllers/document.controller.js";
import { runMigrations } from "./db/migrate.js";
import { PostgresPool } from "./db/pool.js";
import { createRequireAuth } from "./middleware/auth.middleware.js";
import {
  AnthropicLlmProvider,
  DeterministicEmbedder,
  GeminiEmbedder,
  GeminiLlmProvider,
  GroundedFallbackLlmProvider,
  OpenAiEmbedder,
  type IEmbedder,
  type ILlmProvider
} from "./providers/ai.provider.js";
import { Argon2PasswordHasher, Sha256SessionTokenHelper } from "./providers/auth.provider.js";
import { AuthRepository } from "./repositories/auth.repository.js";
import { ChatRepository } from "./repositories/chat.repository.js";
import { DocumentRepository } from "./repositories/document.repository.js";
import { AuthService } from "./services/auth.service.js";
import { ChatService } from "./services/chat.service.js";
import { DocumentService } from "./services/document.service.js";
import { LocalDiskStorage } from "./storage/local-disk.storage.js";

function createEmbedder(): IEmbedder {
  if (
    (ENV.EMBEDDING_PROVIDER === "gemini" ||
      (ENV.EMBEDDING_PROVIDER === "fallback" && ENV.GEMINI_API_KEY.trim().length > 0 && ENV.OPENAI_API_KEY.trim().length === 0)) &&
    ENV.GEMINI_API_KEY.trim().length > 0
  ) {
    return new GeminiEmbedder(
      ENV.GEMINI_API_KEY,
      ENV.EMBEDDING_MODEL,
      ENV.EMBEDDING_DIM,
      ENV.GEMINI_API_BASE_URL
    );
  }
  if (
    (ENV.EMBEDDING_PROVIDER === "openai" ||
      (ENV.EMBEDDING_PROVIDER === "fallback" && ENV.OPENAI_API_KEY.trim().length > 0)) &&
    ENV.OPENAI_API_KEY.trim().length > 0
  ) {
    return new OpenAiEmbedder(
      ENV.OPENAI_API_KEY,
      ENV.EMBEDDING_MODEL,
      ENV.EMBEDDING_DIM,
      ENV.OPENAI_EMBEDDINGS_URL
    );
  }
  return new DeterministicEmbedder(ENV.EMBEDDING_DIM);
}

function createLlm(): ILlmProvider {
  if (
    (ENV.LLM_PROVIDER === "gemini" ||
      (ENV.LLM_PROVIDER === "fallback" && ENV.GEMINI_API_KEY.trim().length > 0 && ENV.ANTHROPIC_API_KEY.trim().length === 0)) &&
    ENV.GEMINI_API_KEY.trim().length > 0
  ) {
    return new GeminiLlmProvider(
      ENV.GEMINI_API_KEY,
      ENV.LLM_MODEL,
      ENV.GEMINI_API_BASE_URL
    );
  }
  if (
    (ENV.LLM_PROVIDER === "anthropic" ||
      (ENV.LLM_PROVIDER === "fallback" && ENV.ANTHROPIC_API_KEY.trim().length > 0)) &&
    ENV.ANTHROPIC_API_KEY.trim().length > 0
  ) {
    return new AnthropicLlmProvider(
      ENV.ANTHROPIC_API_KEY,
      ENV.LLM_MODEL,
      ENV.ANTHROPIC_MESSAGES_URL,
      ENV.ANTHROPIC_VERSION
    );
  }
  return new GroundedFallbackLlmProvider();
}

const dbPool = new PostgresPool(ENV.DATABASE_URL);
const storage = new LocalDiskStorage(ENV.STORAGE_DIR);

const authRepo = new AuthRepository(dbPool);
const documentRepo = new DocumentRepository(dbPool);
const chatRepo = new ChatRepository(dbPool);

const authService = new AuthService(
  authRepo,
  new Argon2PasswordHasher(),
  new Sha256SessionTokenHelper(),
  storage,
  ENV.SESSION_TTL_HOURS
);
const documentService = new DocumentService(documentRepo, storage, ENV.MAX_UPLOAD_BYTES);
const chatService = new ChatService(
  chatRepo,
  createEmbedder(),
  createLlm(),
  ENV.MIN_SIMILARITY,
  ENV.RAG_TOP_K,
  ENV.RAG_RRF_K,
  ENV.DEFAULT_CHAT_TITLE
);

const app = createApp({
  corsOrigin: ENV.CORS_ORIGIN,
  dbHealth: dbPool,
  maxUploadBytes: ENV.MAX_UPLOAD_BYTES,
  authRateLimitWindowMs: ENV.AUTH_RATE_LIMIT_WINDOW_MS,
  authRateLimitMax: ENV.AUTH_RATE_LIMIT_MAX,
  chatRateLimitWindowMs: ENV.CHAT_RATE_LIMIT_WINDOW_MS,
  chatRateLimitMax: ENV.CHAT_RATE_LIMIT_MAX,
  requireAuth: createRequireAuth(
    authService,
    ENV.SESSION_COOKIE_NAME,
    ENV.NODE_ENV === "production"
  ),
  authController: new AuthController(
    authService,
    ENV.NODE_ENV === "production",
    ENV.SESSION_COOKIE_NAME
  ),
  documentController: new DocumentController(documentService),
  chatController: new ChatController(chatService)
});

async function startServer(): Promise<void> {
  await runMigrations(ENV.MIGRATION_DATABASE_URL);

  const server = app.listen(ENV.API_PORT, () => {
    console.log(
      `[api] Listening on port ${ENV.API_PORT} (env=${ENV.NODE_ENV}, llm=${ENV.LLM_MODEL}, embedding=${ENV.EMBEDDING_MODEL})`
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[api] Received ${signal}, shutting down...`);
    server.close(async () => {
      await dbPool.close();
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

void startServer().catch((error: Error) => {
  console.error("[api] Failed to start:", error.message);
  process.exit(1);
});
