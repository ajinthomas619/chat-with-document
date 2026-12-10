import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { AppError } from "../utils/app-error.js";

interface IErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export function errorMiddleware(
  err: Error,
  _req: Request,
  res: Response<IErrorPayload>,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message
      }
    });
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message
      }
    });
    return;
  }

  if (err instanceof MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "File exceeds the 25 MB maximum size limit."
        : err.message;
    res.status(status).json({
      error: {
        code: err.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "UPLOAD_ERROR",
        message
      }
    });
    return;
  }

  console.error("[api] Unhandled error:", err.message);
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred"
    }
  });
}
