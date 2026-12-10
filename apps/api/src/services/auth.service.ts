import type { UserDto } from "@virallens/shared";
import type { IPasswordHasher, ISessionTokenHelper } from "../providers/auth.provider.js";
import { AuthRepository, mapUserDto } from "../repositories/auth.repository.js";
import type { IStorage } from "../storage/local-disk.storage.js";
import { ConflictError, UnauthorizedError } from "../utils/app-error.js";

export interface IAuthSessionResult {
  user: UserDto;
  rawToken: string;
  expiresAt: Date;
}

export class AuthService {
  public constructor(
    private readonly authRepo: AuthRepository,
    private readonly passwordHasher: IPasswordHasher,
    private readonly tokenHelper: ISessionTokenHelper,
    private readonly storage: IStorage,
    private readonly sessionTtlHours: number
  ) {}

  public async register(
    email: string,
    password: string,
    previousRawToken?: string
  ): Promise<IAuthSessionResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.authRepo.findUserByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError("An account with this email already exists");
    }

    const passwordHash = await this.passwordHasher.hash(password);
    const created = await this.authRepo.createUser(normalizedEmail, passwordHash);

    return this.issueSession(mapUserDto(created), previousRawToken);
  }

  public async login(
    email: string,
    password: string,
    previousRawToken?: string
  ): Promise<IAuthSessionResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.authRepo.findUserByEmail(normalizedEmail);
    if (!user) {
      throw new UnauthorizedError("Invalid email or password");
    }

    const valid = await this.passwordHasher.verify(password, user.password_hash);
    if (!valid) {
      throw new UnauthorizedError("Invalid email or password");
    }

    return this.issueSession(mapUserDto(user), previousRawToken);
  }

  public async authenticateSession(
    rawToken: string
  ): Promise<{ user: UserDto; refreshedExpiresAt: Date | null } | null> {
    if (rawToken.trim().length === 0) {
      return null;
    }
    const tokenHash = this.tokenHelper.hashToken(rawToken);
    const session = await this.authRepo.findValidSession(tokenHash);
    if (!session) {
      return null;
    }

    const totalTtlMs = this.sessionTtlHours * 60 * 60 * 1000;
    const remainingMs = session.expires_at.getTime() - Date.now();
    let refreshedExpiresAt: Date | null = null;

    // Sliding session: extend expiration when less than half of the TTL remains.
    if (remainingMs < totalTtlMs / 2) {
      refreshedExpiresAt = new Date(Date.now() + totalTtlMs);
      await this.authRepo.extendSession(session.user_id, tokenHash, refreshedExpiresAt);
    }

    return {
      user: {
        id: session.user_id,
        email: session.email,
        createdAt: session.user_created_at.toISOString()
      },
      refreshedExpiresAt
    };
  }

  public async logout(userId: string, rawToken: string): Promise<void> {
    if (rawToken.trim().length === 0) {
      return;
    }
    const tokenHash = this.tokenHelper.hashToken(rawToken);
    await this.authRepo.deleteSession(userId, tokenHash);
  }

  public async deleteAccount(userId: string): Promise<void> {
    const storageKeys = await this.authRepo.deleteAccountAndCollectStorageKeys(userId);
    for (const key of storageKeys) {
      await this.storage.remove(key);
    }
  }

  private async issueSession(
    user: UserDto,
    previousRawToken?: string
  ): Promise<IAuthSessionResult> {
    if (previousRawToken && previousRawToken.trim().length > 0) {
      const previousHash = this.tokenHelper.hashToken(previousRawToken);
      await this.authRepo.deleteSessionByHash(previousHash);
    }
    await this.authRepo.pruneExpiredSessions(user.id);

    const rawToken = this.tokenHelper.generateToken();
    const tokenHash = this.tokenHelper.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + this.sessionTtlHours * 60 * 60 * 1000);

    await this.authRepo.createSession(tokenHash, user.id, expiresAt);
    return { user, rawToken, expiresAt };
  }
}
