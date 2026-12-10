/**
 * Returns true when a persistence error is a PostgreSQL unique-violation
 * (SQLSTATE 23505), as surfaced directly or wrapped by TypeORM as
 * `QueryFailedError` (`driverError`).
 *
 * Check-then-insert flows race under concurrent duplicate requests: two
 * requests can both pass an existence check before either inserts, so the
 * losing insert fails with 23505. Callers should translate that into a
 * domain outcome (retry with a fresh key, return the existing row, or a
 * 409 Conflict) instead of leaking a 500.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}
