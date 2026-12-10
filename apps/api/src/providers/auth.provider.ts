import crypto from "node:crypto";
import argon2 from "argon2";

export interface IPasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, passwordHash: string): Promise<boolean>;
}

export interface ISessionTokenHelper {
  generateToken(): string;
  hashToken(rawToken: string): string;
}

export class Argon2PasswordHasher implements IPasswordHasher {
  public async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });
  }

  public async verify(password: string, passwordHash: string): Promise<boolean> {
    return argon2.verify(passwordHash, password);
  }
}

export class Sha256SessionTokenHelper implements ISessionTokenHelper {
  public generateToken(): string {
    return crypto.randomBytes(32).toString("hex");
  }

  public hashToken(rawToken: string): string {
    return crypto.createHash("sha256").update(rawToken).digest("hex");
  }
}
