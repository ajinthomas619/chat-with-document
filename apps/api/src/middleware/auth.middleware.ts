import type { UserDto } from "@virallens/shared";
import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "../services/auth.service.js";
import { UnauthorizedError } from "../utils/app-error.js";

export const SESSION_COOKIE_NAME = "vl_session";

export interface IAuthenticatedRequest extends Request {
  authUser?: UserDto;
  sessionToken?: string;
}

export function createRequireAuth(
  authService: AuthService
): (req: IAuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> {
  return async (
    req: IAuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const rawToken = cookies?.[SESSION_COOKIE_NAME] ?? "";

    if (!rawToken) {
      next(new UnauthorizedError("Authentication required"));
      return;
    }

    try {
      const user = await authService.authenticateSession(rawToken);
      if (!user) {
        next(new UnauthorizedError("Session expired or invalid"));
        return;
      }
      req.authUser = user;
      req.sessionToken = rawToken;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAuthUser(req: IAuthenticatedRequest): UserDto {
  if (!req.authUser) {
    throw new UnauthorizedError("Authentication required");
  }
  return req.authUser;
}
