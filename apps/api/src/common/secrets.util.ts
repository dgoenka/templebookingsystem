/**
 * Known placeholder/default secret values shipped in `.env.example`,
 * `docker-compose.yml`, and older installers. Any of these reaching a real
 * deployment means the credential is public knowledge.
 */
const PLACEHOLDER_SECRETS = new Set([
  'replace_with_a_long_random_secret_at_least_32_chars',
  'replace_admin_password',
  'replace_volunteer_password',
  'replace_postgres_password',
  'change_me_in_production',
  'garba_local_dev_pw',
  'garba_local_dev_password',
]);

/** True when a secret value is missing, too short, or a known placeholder. */
export function isWeakSecret(value: string | undefined | null, minLength = 32): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return true;
  if (PLACEHOLDER_SECRETS.has(trimmed)) return true;
  if (/^replace[_\-]/i.test(trimmed)) return true;
  if (/change[_\-]?me/i.test(trimmed)) return true;
  return false;
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
