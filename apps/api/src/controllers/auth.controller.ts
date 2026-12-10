import { LoginInputSchema, RegisterInputSchema } from "@virallens/shared";
import type { NextFunction, Request, Response } from "express";
import {
  requireAuthUser,
  SESSION_COOKIE_NAME,
  type IAuthenticatedRequest
} from "../middleware/auth.middleware.js";
import type { AuthService } from "../services/auth.service.js";

export class AuthController {
  public constructor(
    private readonly authService: AuthService,
    private readonly isProduction: boolean
  ) {}

  private setSessionCookie(
    req: Request,
    res: Response,
    rawToken: string,
    expiresAt: Date
  ): void {
    const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
    res.cookie(SESSION_COOKIE_NAME, rawToken, {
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
      const session = await this.authService.register(body.email, body.password);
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
      const session = await this.authService.login(body.email, body.password);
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

  public logout = async (
    req: IAuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const user = requireAuthUser(req);
      await this.authService.logout(user.id, req.sessionToken ?? "");
      res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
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
      res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };
}
