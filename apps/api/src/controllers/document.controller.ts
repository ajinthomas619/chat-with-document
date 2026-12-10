import type { NextFunction, Response } from "express";
import { z } from "zod";
import { requireAuthUser, type IAuthenticatedRequest } from "../middleware/auth.middleware.js";
import type { DocumentService } from "../services/document.service.js";
import { ValidationError } from "../utils/app-error.js";

const UuidParamSchema = z.object({
  id: z.string().uuid("Invalid document ID")
});

const UploadBodySchema = z.object({
  documentId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200).optional()
});

const SearchQuerySchema = z.object({
  q: z.string().trim().min(2, "Search query must be at least 2 characters").max(200)
});

export class DocumentController {
  public constructor(private readonly documentService: DocumentService) {}

  public list = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const documents = await this.documentService.listDocuments(user.id);
      res.status(200).json({ documents });
    } catch (error) {
      next(error);
    }
  };

  public search = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const query = SearchQuerySchema.parse(req.query);
      const hits = await this.documentService.searchLibrary(user.id, query.q);
      res.status(200).json({ hits });
    } catch (error) {
      next(error);
    }
  };

  public versions = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const params = UuidParamSchema.parse(req.params);
      const versions = await this.documentService.listVersions(user.id, params.id);
      res.status(200).json({ versions });
    } catch (error) {
      next(error);
    }
  };

  public upload = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const file = req.file;
      if (!file) {
        throw new ValidationError("File is required under the 'file' field");
      }

      const body = UploadBodySchema.parse(req.body ?? {});
      const result = await this.documentService.uploadDocument({
        userId: user.id,
        fileName: file.originalname,
        sizeBytes: file.size,
        buffer: file.buffer,
        targetDocumentId: body.documentId ?? null,
        title: body.title ?? null
      });

      res.status(result.deduplicated ? 200 : 202).json(result);
    } catch (error) {
      next(error);
    }
  };

  public download = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const params = UuidParamSchema.parse(req.params);
      const file = await this.documentService.downloadCurrentDocument(user.id, params.id);

      const safeFilename = file.filename.replace(/"/g, "");
      const disposition =
        file.mime === "application/pdf"
          ? `inline; filename="${safeFilename}"`
          : `attachment; filename="${safeFilename}"`;

      res.setHeader("Content-Type", file.mime);
      res.setHeader("Content-Disposition", disposition);
      res.status(200).send(file.data);
    } catch (error) {
      next(error);
    }
  };

  public remove = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const params = UuidParamSchema.parse(req.params);
      await this.documentService.deleteDocument(user.id, params.id);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };
}
