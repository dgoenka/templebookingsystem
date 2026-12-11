import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { IStorageProvider } from './storage.interface';

/**
 * Local filesystem implementation of {@link IStorageProvider}.
 * Stores booking receipts and assets inside a configurable base directory
 * with path-traversal protection.
 */
@Injectable()
export class LocalStorageProvider implements IStorageProvider {
  private readonly logger = new Logger(LocalStorageProvider.name);
  private readonly baseDir: string;

  /**
   * @param baseDir Root directory for local file storage.
   */
  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  /**
   * Resolves a logical key to an absolute path while preventing directory traversal.
   */
  private resolveSafePath(key: string): string {
    const normalizedKey = key.replace(/^\/+/, '');
    const targetPath = path.resolve(this.baseDir, normalizedKey);
    if (!targetPath.startsWith(this.baseDir + path.sep) && targetPath !== this.baseDir) {
      throw new Error(`Invalid storage key outside base directory: ${key}`);
    }
    return targetPath;
  }

  /** {@inheritDoc} */
  async putObject(key: string, content: Buffer | string): Promise<string> {
    const filePath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content);
    this.logger.debug(`Stored object locally at ${key}`);
    return key;
  }

  /** {@inheritDoc} */
  async getObject(key: string): Promise<Buffer | null> {
    const filePath = this.resolveSafePath(key);
    try {
      return await fs.readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /** {@inheritDoc} */
  async deleteObject(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /** {@inheritDoc} */
  async exists(key: string): Promise<boolean> {
    const filePath = this.resolveSafePath(key);
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /** {@inheritDoc} */
  getProviderName(): string {
    return 'local';
  }
}
