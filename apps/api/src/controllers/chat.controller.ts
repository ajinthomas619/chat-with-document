import {
  AskChatInputSchema,
  CreateChatInputSchema,
  FeedbackInputSchema,
  type ChatStreamEventDto
} from "@virallens/shared";
import type { NextFunction, Response } from "express";
import { z } from "zod";
import { requireAuthUser, type IAuthenticatedRequest } from "../middleware/auth.middleware.js";
import type { ChatService } from "../services/chat.service.js";

const ChatIdParamSchema = z.object({
  id: z.string().uuid("Invalid chat ID")
});

const FeedbackParamsSchema = z.object({
  id: z.string().uuid("Invalid chat ID"),
  messageId: z.string().uuid("Invalid message ID")
});

function writeSseEvent(res: Response, event: ChatStreamEventDto): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export class ChatController {
  public constructor(private readonly chatService: ChatService) {}

  public list = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const chats = await this.chatService.listChats(user.id);
      res.status(200).json({ chats });
    } catch (error) {
      next(error);
    }
  };

  public create = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const body = CreateChatInputSchema.parse(req.body ?? {});
      const chat = await this.chatService.createChat(user.id, body.title);
      res.status(201).json({ chat });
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
      const params = ChatIdParamSchema.parse(req.params);
      await this.chatService.deleteChat(user.id, params.id);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };

  public messages = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const params = ChatIdParamSchema.parse(req.params);
      const messages = await this.chatService.getMessages(user.id, params.id);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  };

  public askStream = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    let streamStarted = false;
    try {
      const user = requireAuthUser(req);
      const params = ChatIdParamSchema.parse(req.params);
      const body = AskChatInputSchema.parse(req.body);

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();
      streamStarted = true;

      const message = await this.chatService.askStream({
        userId: user.id,
        chatId: params.id,
        question: body.question,
        documentIds: body.documentIds ?? null,
        onToken: (token) => {
          writeSseEvent(res, { type: "token", token });
        }
      });

      writeSseEvent(res, { type: "done", message });
      res.end();
    } catch (error) {
      if (streamStarted) {
        writeSseEvent(res, {
          type: "error",
          message: error instanceof Error ? error.message : "Failed to stream response"
        });
        res.end();
        return;
      }
      next(error);
    }
  };

  public feedback = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      const params = FeedbackParamsSchema.parse(req.params);
      const body = FeedbackInputSchema.parse(req.body);
      await this.chatService.submitFeedback(
        user.id,
        params.id,
        params.messageId,
        body.feedback
      );
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };
}
