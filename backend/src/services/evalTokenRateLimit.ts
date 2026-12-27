import { NextFunction, Request, Response } from 'express';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 60;
const MAX_TRACKED_ADDRESSES = 10_000;
const OVERFLOW_KEY = '__eval-token-rate-limit-overflow__';

interface RateWindow {
  startedAt: number;
  count: number;
}

const windows = new Map<string, RateWindow>();

export function evalTokenRateLimit(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  let key = req.ip || req.socket.remoteAddress || 'unknown';
  if (!windows.has(key) && windows.size >= MAX_TRACKED_ADDRESSES) key = OVERFLOW_KEY;
  let window = windows.get(key);
  if (!window || now - window.startedAt >= WINDOW_MS) {
    window = { startedAt: now, count: 0 };
    windows.set(key, window);
  }

  if (window.count >= MAX_REQUESTS_PER_WINDOW) {
    const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now - window.startedAt)) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.setHeader('Cache-Control', 'no-store');
    res.status(429).json({ error: 'Too many evaluation token requests. Try again later.' });
    return;
  }

  window.count += 1;
  if (windows.size > 1000) {
    for (const [address, entry] of windows) {
      if (now - entry.startedAt >= WINDOW_MS) windows.delete(address);
    }
  }
  next();
}

export const evalTokenRateLimitPolicy = Object.freeze({
  maxRequests: MAX_REQUESTS_PER_WINDOW,
  windowMs: WINDOW_MS,
});

export function resetEvalTokenRateLimitForTests(): void {
  windows.clear();
}
