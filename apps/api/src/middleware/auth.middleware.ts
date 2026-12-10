import type { UserDto } from "@virallens/shared";
import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "../services/auth.service.js";
import { UnauthorizedError } from "../utils/app-error.js";

export interface IAuthenticatedRequest extends Request {
  authUser?: UserDto;
  sessionToken?: string;
}

export function createRequireAuth(
  authService: AuthService,
  sessionCookieName: string,
  isProduction: boolean
): (req: IAuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> {
  return async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    const rawToken = cookies?.[sessionCookieName] ?? "";

    if (!rawToken) {
      next(new UnauthorizedError("Authentication required"));
      return;
    }

    try {
      const auth = await authService.authenticateSession(rawToken);
      if (!auth) {
        next(new UnauthorizedError("Session expired or invalid"));
        return;
      }
      if (auth.refreshedExpiresAt) {
        const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
        res.cookie(sessionCookieName, rawToken, {
          httpOnly: true,
          secure: isProduction && isHttps,
          sameSite: "lax",
          expires: auth.refreshedExpiresAt,
          path: "/"
        });
      }
      req.authUser = auth.user;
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
