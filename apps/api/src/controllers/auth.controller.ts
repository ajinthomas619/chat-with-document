import { LoginInputSchema, RegisterInputSchema } from "@virallens/shared";
import type { NextFunction, Request, Response } from "express";
import {
  requireAuthUser,
  type IAuthenticatedRequest
} from "../middleware/auth.middleware.js";
import type { AuthService } from "../services/auth.service.js";

export class AuthController {
  public constructor(
    private readonly authService: AuthService,
    private readonly isProduction: boolean,
    private readonly sessionCookieName: string
  ) {}

  private setSessionCookie(
    req: Request,
    res: Response,
    rawToken: string,
    expiresAt: Date
  ): void {
    const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
    res.cookie(this.sessionCookieName, rawToken, {
      httpOnly: true,
      secure: this.isProduction && isHttps,
      sameSite: "lax",
      expires: expiresAt,
      path: "/"
    });
  }

  public register = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const body = RegisterInputSchema.parse(req.body);
      const cookies = req.cookies as Record<string, string | undefined> | undefined;
      const previousToken = cookies?.[this.sessionCookieName];
      const session = await this.authService.register(body.email, body.password, previousToken);
      this.setSessionCookie(req, res, session.rawToken, session.expiresAt);
      res.status(201).json({ user: session.user });
    } catch (error) {
      next(error);
    }
  };

  public login = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const body = LoginInputSchema.parse(req.body);
      const cookies = req.cookies as Record<string, string | undefined> | undefined;
      const previousToken = cookies?.[this.sessionCookieName];
      const session = await this.authService.login(body.email, body.password, previousToken);
      this.setSessionCookie(req, res, session.rawToken, session.expiresAt);
      res.status(200).json({ user: session.user });
    } catch (error) {
      next(error);
    }
  };

  public me = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  };

  private clearSessionCookie(req: Request, res: Response): void {
    const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
    res.clearCookie(this.sessionCookieName, {
      httpOnly: true,
      secure: this.isProduction && isHttps,
      sameSite: "lax",
      path: "/"
    });
  }

  public logout = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      await this.authService.logout(user.id, req.sessionToken ?? "");
      this.clearSessionCookie(req, res);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };

  public deleteAccount = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      await this.authService.deleteAccount(user.id);
      this.clearSessionCookie(req, res);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };
}
