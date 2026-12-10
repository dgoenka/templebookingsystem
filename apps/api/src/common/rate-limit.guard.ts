import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RATE_LIMIT_KEY, type RateLimitOptions } from './rate-limit.decorator';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window, in-memory rate limiter (per API instance). Applied globally
 * but only active on handlers decorated with `@RateLimit(...)`. State is
 * per-process: horizontally scaled deployments should move this to Redis,
 * but per-instance limiting still blunts credential stuffing and floods.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { body?: Record<string, unknown> }>();
    const res = http.getResponse<Response>();

    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    let key = `${context.getHandler().name}:${ip}`;
    if (options.accountKey) {
      const identifier = (req.body?.username ?? req.body?.email ?? '')
        .toString()
        .trim()
        .toLowerCase();
      if (identifier) key = `${key}:${identifier.slice(0, 128)}`;
    }

    const now = Date.now();
    // Opportunistic cleanup so the map can't grow without bound.
    if (this.buckets.size > 10000) {
      for (const [k, bucket] of this.buckets) {
        if (bucket.resetAt <= now) this.buckets.delete(k);
      }
    }

    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;

    if (bucket.count > options.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        'Too many requests. Please wait and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
