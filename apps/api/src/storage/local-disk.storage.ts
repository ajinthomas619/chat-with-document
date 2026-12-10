import fs from "node:fs/promises";
import path from "node:path";

export interface IStorage {
  put(userId: string, versionId: string, data: Buffer): Promise<string>;
  getStream(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
  listAllKeys(): Promise<string[]>;
}

export class LocalDiskStorage implements IStorage {
  public constructor(private readonly rootDir: string) {}

  public async put(userId: string, versionId: string, data: Buffer): Promise<string> {
    const relativeKey = path.join(userId, versionId);
    const fullPath = this.resolveSafePath(relativeKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, data);
    return relativeKey;
  }

  public async getStream(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return fs.readFile(fullPath);
  }

  public async remove(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    try {
      await fs.unlink(fullPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  public async listAllKeys(): Promise<string[]> {
    const keys: string[] = [];
    try {
      const userDirs = await fs.readdir(this.rootDir, { withFileTypes: true });
      for (const userEntry of userDirs) {
        if (!userEntry.isDirectory()) {
          continue;
        }
        const userPath = path.join(this.rootDir, userEntry.name);
        const versionFiles = await fs.readdir(userPath, { withFileTypes: true });
        for (const fileEntry of versionFiles) {
          if (fileEntry.isFile()) {
            keys.push(path.join(userEntry.name, fileEntry.name));
          }
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
    return keys;
  }

  private resolveSafePath(storageKey: string): string {
    const resolvedRoot = path.resolve(this.rootDir);
    const resolvedTarget = path.resolve(resolvedRoot, storageKey);
    if (!resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
      throw new Error("Invalid storage key path traversal attempt");
    }
    return resolvedTarget;
  }
}
