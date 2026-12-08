import * as crypto from 'node:crypto';

const KEY_LENGTH = 64;

/**
 * Hashes a plaintext password using Node's built-in `scrypt` with a 16-byte random salt.
 *
 * @param password Plaintext password.
 * @returns Encoded string in the format `<saltHex>:<hashHex>`.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored `<saltHex>:<hashHex>` scrypt hash
 * using constant-time comparison to prevent timing attacks.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, KEY_LENGTH);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}
