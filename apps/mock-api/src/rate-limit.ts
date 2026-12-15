/** In-memory fixed-window rate limiter, keyed by client IP. Enough for the mock; the real backend uses a shared store. */
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './errors';

export function rateLimit(options: { name: string; limit: number; windowMs: number; message: string }) {
  const hits = new Map<string, number[]>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < options.windowMs);
    if (recent.length >= options.limit) {
      hits.set(key, recent);
      return next(new HttpError(429, 'rate_limited', options.message));
    }
    recent.push(now);
    hits.set(key, recent);
    // Drop idle keys now and then so the map cannot grow without bound
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < options.windowMs)) hits.delete(k);
    next();
  };
}
