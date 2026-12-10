import { MAX_UPLOAD_SIZE_BYTES } from "@virallens/shared";

export interface IWebEnvConfig {
  apiUrl: string;
  pollIntervalMs: number;
  maxUploadBytes: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getWebEnv(): IWebEnvConfig {
  return {
    apiUrl: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api",
    pollIntervalMs: parsePositiveInt(process.env.NEXT_PUBLIC_POLL_INTERVAL_MS, 2500),
    maxUploadBytes: parsePositiveInt(
      process.env.NEXT_PUBLIC_MAX_UPLOAD_BYTES,
      MAX_UPLOAD_SIZE_BYTES
    )
  };
}
