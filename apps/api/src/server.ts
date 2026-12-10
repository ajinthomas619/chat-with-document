import { createApp } from "./app.js";
import { ENV } from "./config/env.js";
import { AuthController } from "./controllers/auth.controller.js";
import { ChatController } from "./controllers/chat.controller.js";
import { DocumentController } from "./controllers/document.controller.js";
import { PostgresPool } from "./db/pool.js";
import { createRequireAuth } from "./middleware/auth.middleware.js";
import {
  AnthropicLlmProvider,
  DeterministicEmbedder,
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
  if (ENV.OPENAI_API_KEY.trim().length > 0) {
    return new OpenAiEmbedder(ENV.OPENAI_API_KEY, ENV.EMBEDDING_MODEL, ENV.EMBEDDING_DIM);
  }
  return new DeterministicEmbedder(ENV.EMBEDDING_DIM);
}

function createLlm(): ILlmProvider {
  if (ENV.ANTHROPIC_API_KEY.trim().length > 0) {
    return new AnthropicLlmProvider(ENV.ANTHROPIC_API_KEY, ENV.LLM_MODEL);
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
const documentService = new DocumentService(documentRepo, storage);
const chatService = new ChatService(
  chatRepo,
  createEmbedder(),
  createLlm(),
  ENV.MIN_SIMILARITY
);

const app = createApp({
  corsOrigin: ENV.CORS_ORIGIN,
  dbHealth: dbPool,
  requireAuth: createRequireAuth(authService),
  authController: new AuthController(authService, ENV.NODE_ENV === "production"),
  documentController: new DocumentController(documentService),
  chatController: new ChatController(chatService)
});

const server = app.listen(ENV.API_PORT, () => {
  console.log(
    `[api] Listening on port ${ENV.API_PORT} (env=${ENV.NODE_ENV}, llm=${ENV.LLM_MODEL}, embedding=${ENV.EMBEDDING_MODEL})`
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[api] Received ${signal}, shutting down...`);
  server.close(async () => {
    await dbPool.close();
    process.exit(0);
  });
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
