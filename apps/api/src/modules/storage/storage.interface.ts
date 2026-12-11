/**
 * Injection token for the configurable storage provider.
 */
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

/**
 * Abstraction over object/file storage so the application can switch between
 * local filesystem storage and cloud providers (e.g., AWS S3, Cloudflare R2, MinIO)
 * via environment configuration without changing business logic.
 */
export interface IStorageProvider {
  /**
   * Persists a buffer or string at the given logical key.
   *
   * @param key Relative storage key (e.g., "receipts/GRB-12345.json").
   * @param content File payload to store.
   * @param contentType Optional MIME type metadata.
   * @returns The canonical storage key where the object was saved.
   */
  putObject(key: string, content: Buffer | string, contentType?: string): Promise<string>;

  /**
   * Retrieves an object by its storage key.
   *
   * @param key Logical storage key.
   * @returns File contents as a Buffer, or null if not found.
   */
  getObject(key: string): Promise<Buffer | null>;

  /**
   * Deletes an object by its storage key.
   *
   * @param key Logical storage key.
   */
  deleteObject(key: string): Promise<void>;

  /**
   * Checks whether an object exists at the given key.
   *
   * @param key Logical storage key.
   */
  exists(key: string): Promise<boolean>;

  /**
   * Returns the active provider identifier (e.g., "local" or "s3").
   */
  getProviderName(): string;
}
