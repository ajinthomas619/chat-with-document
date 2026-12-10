import { MAX_UPLOAD_SIZE_BYTES, type HealthResponseDto } from "@virallens/shared";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import type { AuthController } from "./controllers/auth.controller.js";
import type { ChatController } from "./controllers/chat.controller.js";
import type { DocumentController } from "./controllers/document.controller.js";
import type { IDatabaseHealthChecker } from "./db/pool.js";
import type { IAuthenticatedRequest } from "./middleware/auth.middleware.js";
import { errorMiddleware } from "./middleware/error.middleware.js";

function rejectOversizedContentLength(maxUploadBytes: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rawLength = req.headers["content-length"];
    if (rawLength) {
      const parsedLength = Number.parseInt(rawLength, 10);
      if (!Number.isNaN(parsedLength) && parsedLength > maxUploadBytes + 64 * 1024) {
        const maxMb = Math.round(maxUploadBytes / (1024 * 1024));
        res.status(413).json({
          error: {
            code: "FILE_TOO_LARGE",
            message: `Upload rejected: file exceeds the ${maxMb} MB maximum size limit.`
          }
        });
        return;
      }
    }
    next();
  };
}

export interface IAppDependencies {
  corsOrigin: string;
  dbHealth: IDatabaseHealthChecker;
  maxUploadBytes?: number;
  authRateLimitWindowMs?: number;
  authRateLimitMax?: number;
  chatRateLimitWindowMs?: number;
  chatRateLimitMax?: number;
  requireAuth?: (req: IAuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
  authController?: AuthController;
  documentController?: DocumentController;
  chatController?: ChatController;
}

export function createApp(deps: IAppDependencies): Express {
  const app = express();
  const maxUploadBytes = deps.maxUploadBytes ?? MAX_UPLOAD_SIZE_BYTES;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes }
  });
  const allowedOrigins = new Set(
    deps.corsOrigin
      .split(",")
      .map((o) => o.trim())
      .filter((o) => o.length > 0)
  );
  if (allowedOrigins.has("http://localhost:3000")) {
    allowedOrigins.add("http://127.0.0.1:3000");
    allowedOrigins.add("http://0.0.0.0:3000");
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin || allowedOrigins.has(requestOrigin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${requestOrigin} not allowed by CORS`));
      },
      credentials: true
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));

  const authLimiter = rateLimit({
    windowMs: deps.authRateLimitWindowMs ?? 900000,
    max: deps.authRateLimitMax ?? 60,
    standardHeaders: true,
    legacyHeaders: false
  });

  const chatLimiter = rateLimit({
    windowMs: deps.chatRateLimitWindowMs ?? 60000,
    max: deps.chatRateLimitMax ?? 30,
    standardHeaders: true,
    legacyHeaders: false
  });

  app.get("/api/health", async (_req: Request, res: Response<HealthResponseDto>) => {
    let dbConnected = false;
    try {
      dbConnected = await deps.dbHealth.checkHealth();
    } catch {
      dbConnected = false;
    }

    const body: HealthResponseDto = {
      status: dbConnected ? "ok" : "degraded",
      database: dbConnected ? "connected" : "disconnected",
      service: "api",
      timestamp: new Date().toISOString()
    };

    res.status(dbConnected ? 200 : 503).json(body);
  });

  if (deps.requireAuth && deps.authController && deps.documentController && deps.chatController) {
    const auth = deps.requireAuth;

    // Auth routes
    app.post("/api/auth/register", authLimiter, deps.authController.register);
    app.post("/api/auth/login", authLimiter, deps.authController.login);
    app.post("/api/auth/logout", auth, deps.authController.logout);
    app.get("/api/auth/me", auth, deps.authController.me);
    app.delete("/api/auth/account", auth, deps.authController.deleteAccount);

    // Document routes
    app.get("/api/documents", auth, deps.documentController.list);
    app.get("/api/documents/search", auth, deps.documentController.search);
    app.post(
      "/api/documents",
      auth,
      rejectOversizedContentLength(maxUploadBytes),
      upload.single("file"),
      deps.documentController.upload
    );
    app.get("/api/documents/:id/versions", auth, deps.documentController.versions);
    app.get("/api/documents/:id/download", auth, deps.documentController.download);
    app.delete("/api/documents/:id", auth, deps.documentController.remove);

    // Chat routes
    app.get("/api/chats", auth, deps.chatController.list);
    app.post("/api/chats", auth, deps.chatController.create);
    app.delete("/api/chats/:id", auth, deps.chatController.remove);
    app.get("/api/chats/:id/messages", auth, deps.chatController.messages);
    app.post("/api/chats/:id/messages", auth, chatLimiter, deps.chatController.askStream);
    app.post(
      "/api/chats/:id/messages/:messageId/feedback",
      auth,
      deps.chatController.feedback
    );
  }

  app.use(errorMiddleware);

  return app;
}
