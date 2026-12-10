import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimit';

export interface RateLimitOptions {
  /** Max requests allowed per window per key. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /**
   * When true, additionally bucket by the login identifier in the request
   * body (`username`/`email`), so one account can't be hammered from many IPs.
   */
  accountKey?: boolean;
}

/**
 * Declares a fixed-window rate limit for a handler. Enforced by
 * {@link RateLimitGuard}; routes without the decorator are unlimited.
 */
export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);
