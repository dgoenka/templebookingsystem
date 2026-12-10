import * as crypto from 'node:crypto';

const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, derived) => {
      if (error) {
        reject(error);
      } else {
        resolve(derived);
      }
    });
  });
}

/**
 * A syntactically valid scrypt hash that matches no password. Login verifies
 * against this when the account doesn't exist (or is inactive) so response
 * timing doesn't reveal whether an account exists.
 */
export const DUMMY_PASSWORD_HASH = `${'ab'.repeat(16)}:${'cd'.repeat(64)}`;

/**
 * Hashes a plaintext password using Node's async `scrypt` (libuv threadpool,
 * never blocks the event loop) with a 16-byte random salt.
 *
 * @param password Plaintext password.
 * @returns Encoded string in the format `<saltHex>:<hashHex>`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt);
  return `${salt}:${derived.toString('hex')}`;
}

/**
 * Verifies a plaintext password against a stored `<saltHex>:<hashHex>` scrypt hash
 * using constant-time comparison to prevent timing attacks.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) {
    return false;
  }
  let derived: Buffer;
  try {
    derived = await scryptAsync(password, salt);
  } catch {
    return false;
  }
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}
