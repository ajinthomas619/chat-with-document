import crypto from "node:crypto";
import type { DocumentDto, DocumentVersionDto, LibrarySearchHitDto } from "@virallens/shared";
import { fileTypeFromBuffer } from "file-type";
import { DocumentRepository } from "../repositories/document.repository.js";
import type { IStorage } from "../storage/local-disk.storage.js";
import { NotFoundError, ValidationError } from "../utils/app-error.js";

const ALLOWED_BINARY_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);
const ALLOWED_TEXT_EXTENSIONS = [".txt", ".md"];

function isValidUtf8Text(buffer: Buffer): boolean {
  if (buffer.includes(0)) {
    return false;
  }
  const text = buffer.toString("utf-8").trim();
  if (text.length === 0) {
    return false;
  }
  const head = text.slice(0, 512).toLowerCase();
  if (
    head.startsWith("<!doctype html") ||
    head.startsWith("<html") ||
    head.includes("<script") ||
    head.startsWith("<svg") ||
    head.startsWith("#!/bin/")
  ) {
    return false;
  }
  return true;
}

export class DocumentService {
  public constructor(
    private readonly documentRepo: DocumentRepository,
    private readonly storage: IStorage,
    private readonly maxUploadBytes: number
  ) {}

  public async listDocuments(userId: string): Promise<DocumentDto[]> {
    return this.documentRepo.listByUser(userId);
  }

  public async listVersions(userId: string, documentId: string): Promise<DocumentVersionDto[]> {
    const versions = await this.documentRepo.listVersions(userId, documentId);
    if (versions.length === 0) {
      throw new NotFoundError("Document not found");
    }
    return versions;
  }

  public async searchLibrary(userId: string, query: string): Promise<LibrarySearchHitDto[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      throw new ValidationError("Search query must be at least 2 characters");
    }
    return this.documentRepo.searchLibrary(userId, trimmed);
  }

  public async uploadDocument(input: {
    userId: string;
    fileName: string;
    sizeBytes: number;
    buffer: Buffer;
    targetDocumentId: string | null;
    title: string | null;
  }): Promise<{ deduplicated: boolean; documentId: string; versionId: string }> {
    if (input.sizeBytes === 0 || input.buffer.length === 0) {
      throw new ValidationError("Uploaded file is empty");
    }
    if (input.sizeBytes > this.maxUploadBytes) {
      const maxMb = Math.round(this.maxUploadBytes / (1024 * 1024));
      throw new ValidationError(`File exceeds maximum allowed size of ${maxMb} MB`);
    }

    const detected = await fileTypeFromBuffer(input.buffer);
    let resolvedMime: string | null = null;

    if (detected) {
      if (!ALLOWED_BINARY_MIMES.has(detected.mime)) {
        throw new ValidationError(
          `Unsupported file type (${detected.mime}). Allowed types: PDF, DOCX, TXT, MD.`
        );
      }
      resolvedMime = detected.mime;
    } else {
      const lower = input.fileName.toLowerCase();
      const hasTextExt = ALLOWED_TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!hasTextExt || !isValidUtf8Text(input.buffer)) {
        throw new ValidationError(
          "Could not verify file type. Allowed types: PDF, DOCX, TXT, MD."
        );
      }
      resolvedMime = lower.endsWith(".md") ? "text/markdown" : "text/plain";
    }

    const sha256 = crypto.createHash("sha256").update(input.buffer).digest("hex");
    const existing = await this.documentRepo.findDuplicateCurrentBySha256(
      input.userId,
      sha256
    );
    if (existing && existing.currentVersionId) {
      return {
        deduplicated: true,
        documentId: existing.id,
        versionId: existing.currentVersionId
      };
    }

    const versionId = crypto.randomUUID();
    const storageKey = await this.storage.put(input.userId, versionId, input.buffer);
    const cleanTitle = (input.title?.trim() || input.fileName).trim();

    try {
      const created = await this.documentRepo.createQueuedUpload({
        userId: input.userId,
        documentId: input.targetDocumentId,
        title: cleanTitle,
        versionId,
        filename: input.fileName,
        mime: resolvedMime,
        sizeBytes: input.sizeBytes,
        sha256,
        storageKey
      });

      return {
        deduplicated: false,
        documentId: created.documentId,
        versionId: created.versionId
      };
    } catch (error) {
      await this.storage.remove(storageKey);
      if (error instanceof Error && error.message === "TARGET_DOCUMENT_NOT_FOUND") {
        throw new NotFoundError("Target document not found");
      }
      throw error;
    }
  }

  public async downloadCurrentDocument(
    userId: string,
    documentId: string
  ): Promise<{ filename: string; mime: string; data: Buffer }> {
    const fileMeta = await this.documentRepo.getCurrentVersionFile(userId, documentId);
    if (!fileMeta) {
      throw new NotFoundError("Document file not found");
    }
    const data = await this.storage.getStream(fileMeta.storageKey);
    return {
      filename: fileMeta.filename,
      mime: fileMeta.mime,
      data
    };
  }

  public async deleteDocument(userId: string, documentId: string): Promise<void> {
    const result = await this.documentRepo.hardDeleteDocumentAndRedactCitations(
      userId,
      documentId
    );
    if (!result.deleted) {
      throw new NotFoundError("Document not found");
    }
    for (const key of result.storageKeys) {
      await this.storage.remove(key);
    }
  }
}
