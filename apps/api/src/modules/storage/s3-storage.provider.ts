import { Injectable, Logger } from '@nestjs/common';
import type { IStorageProvider } from './storage.interface';

/**
 * Configuration options for S3-compatible object storage.
 */
export interface S3StorageOptions {
  bucket: string;
  region: string;
  endpoint?: string;
}

/**
 * S3-compatible implementation skeleton of {@link IStorageProvider}.
 * Activated when `STORAGE_PROVIDER=s3`. Replace the stubbed transport calls
 * with `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, etc.)
 * when deploying to AWS S3, MinIO, or Cloudflare R2.
 */
@Injectable()
export class S3StorageProvider implements IStorageProvider {
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly memoryFallback = new Map<string, Buffer>();

  constructor(private readonly options: S3StorageOptions) {
    this.logger.log(
      `Initialized S3StorageProvider (bucket=${options.bucket}, region=${options.region})`,
    );
  }

  /** {@inheritDoc} */
  async putObject(key: string, content: Buffer | string): Promise<string> {
    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    // Production integration point: replace with S3Client.send(new PutObjectCommand(...))
    this.memoryFallback.set(key, buffer);
    this.logger.warn(
      `S3 adapter stub stored ${key} in memory fallback for bucket ${this.options.bucket}`,
    );
    return key;
  }

  /** {@inheritDoc} */
  async getObject(key: string): Promise<Buffer | null> {
    return this.memoryFallback.get(key) ?? null;
  }

  /** {@inheritDoc} */
  async deleteObject(key: string): Promise<void> {
    this.memoryFallback.delete(key);
  }

  /** {@inheritDoc} */
  async exists(key: string): Promise<boolean> {
    return this.memoryFallback.has(key);
  }

  /** {@inheritDoc} */
  getProviderName(): string {
    return 's3';
  }
}
