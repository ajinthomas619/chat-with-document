import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.enum(["connected", "disconnected"]),
  service: z.string(),
  timestamp: z.string()
});

export type HealthResponseDto = z.infer<typeof HealthResponseSchema>;

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024;

export const RegisterInputSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be 128 characters or fewer")
    .regex(/[A-Za-z]/, "Password must contain at least one letter")
    .regex(/[0-9]/, "Password must contain at least one number")
});

export type RegisterInputDto = z.infer<typeof RegisterInputSchema>;

export const LoginInputSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(1, "Password is required")
});

export type LoginInputDto = z.infer<typeof LoginInputSchema>;

export const UserDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  createdAt: z.string()
});

export type UserDto = z.infer<typeof UserDtoSchema>;

export const DocumentVersionStatusSchema = z.enum([
  "queued",
  "processing",
  "ready",
  "failed",
  "superseded"
]);

export type DocumentVersionStatus = z.infer<typeof DocumentVersionStatusSchema>;

export const DocumentVersionDtoSchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
  versionNo: z.number().int().positive(),
  filename: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  status: DocumentVersionStatusSchema,
  error: z.string().nullable(),
  pageCount: z.number().int().nullable(),
  progressPages: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
  summary: z.string().nullable(),
  topics: z.array(z.string()),
  suggestedQuestions: z.array(z.string()),
  createdAt: z.string()
});

export type DocumentVersionDto = z.infer<typeof DocumentVersionDtoSchema>;

export const DocumentDtoSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  currentVersionId: z.string().uuid().nullable(),
  latestVersion: DocumentVersionDtoSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export type DocumentDto = z.infer<typeof DocumentDtoSchema>;

export const LibrarySearchHitDtoSchema = z.object({
  chunkId: z.string().uuid(),
  documentId: z.string().uuid(),
  documentTitle: z.string(),
  versionNo: z.number().int().positive(),
  pageStart: z.number().int().positive(),
  pageEnd: z.number().int().positive(),
  snippet: z.string(),
  rank: z.number()
});

export type LibrarySearchHitDto = z.infer<typeof LibrarySearchHitDtoSchema>;

export const CreateChatInputSchema = z.object({
  title: z.string().trim().min(1).max(120).optional()
});

export type CreateChatInputDto = z.infer<typeof CreateChatInputSchema>;

export const ChatDtoSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  createdAt: z.string()
});

export type ChatDto = z.infer<typeof ChatDtoSchema>;

export const AskChatInputSchema = z.object({
  question: z.string().trim().min(1, "Question is required").max(4000),
  documentIds: z.array(z.string().uuid()).optional()
});

export type AskChatInputDto = z.infer<typeof AskChatInputSchema>;

export const FeedbackInputSchema = z.object({
  feedback: z.enum(["up", "down"])
});

export type FeedbackInputDto = z.infer<typeof FeedbackInputSchema>;

export const MessageStatusSchema = z.enum(["ok", "abstained", "redacted", "error"]);
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const ConfidenceLevelSchema = z.enum(["strong", "moderate", "weak"]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const CitationDtoSchema = z.object({
  id: z.string().uuid(),
  marker: z.number().int().positive(),
  chunkId: z.string().uuid().nullable(),
  documentId: z.string().uuid().nullable(),
  versionId: z.string().uuid().nullable(),
  documentTitle: z.string().nullable(),
  versionNo: z.number().int().nullable(),
  pageStart: z.number().int().nullable(),
  pageEnd: z.number().int().nullable(),
  snippet: z.string().nullable()
});

export type CitationDto = z.infer<typeof CitationDtoSchema>;

export const MessageDtoSchema = z.object({
  id: z.string().uuid(),
  chatId: z.string().uuid(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  status: MessageStatusSchema,
  confidenceLevel: ConfidenceLevelSchema.nullable(),
  supportSummary: z.string().nullable(),
  hasConflict: z.boolean(),
  suggestedFollowups: z.array(z.string()),
  feedback: z.enum(["up", "down"]).nullable(),
  citations: z.array(CitationDtoSchema),
  createdAt: z.string()
});

export type MessageDto = z.infer<typeof MessageDtoSchema>;

export type ChatStreamEventDto =
  | { type: "token"; token: string }
  | { type: "done"; message: MessageDto }
  | { type: "error"; message: string };
