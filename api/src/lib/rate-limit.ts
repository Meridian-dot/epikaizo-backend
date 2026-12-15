// Simple in-memory limits, so one visitor can't flood the booking forms or guess passwords.
// Kept in the API's memory: they reset when the API restarts, which is fine for one small
// server. (With several servers this would need a shared store such as Redis.)
import type { Request, RequestHandler } from "express";
import { HttpError } from "../middleware/errors.js";

interface Window {
  count: number;
  resetAt: number; // ms since epoch
}

/** Counts events per key inside a rolling fixed window. */
export class Counter {
  private windows = new Map<string, Window>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** How many events are left for this key before it is blocked. */
  remaining(key: string, now = Date.now()): number {
    const w = this.windows.get(key);
    if (!w || w.resetAt <= now) return this.limit;
    return Math.max(0, this.limit - w.count);
  }

  /** Records one event. */
  hit(key: string, now = Date.now()): void {
    const w = this.windows.get(key);
    if (!w || w.resetAt <= now) this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
    else w.count += 1;
    if (this.windows.size > 10_000) this.sweep(now); // keep memory bounded
  }

  /** Minutes until this key is allowed again (at least 1). */
  minutesLeft(key: string, now = Date.now()): number {
    const w = this.windows.get(key);
    return w ? Math.max(1, Math.ceil((w.resetAt - now) / 60_000)) : 1;
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  private sweep(now: number) {
    for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
  }
}

/** The visitor's address. Behind Render's proxy this needs app.set("trust proxy", 1). */
export const clientKey = (req: Request) => req.ip ?? "unknown";

/** Middleware: at most `limit` requests per visitor per `windowMs`, then 429 too_many_requests. */
export function limitRequests(limit: number, windowMs: number): RequestHandler {
  const counter = new Counter(limit, windowMs);
  return (req, _res, next) => {
    const key = clientKey(req);
    if (counter.remaining(key) === 0) {
      next(
        new HttpError(
          429,
          "too_many_requests",
          `Too many requests from this connection. Please wait ${counter.minutesLeft(key)} minute(s) and try again, or call us.`,
        ),
      );
      return;
    }
    counter.hit(key);
    next();
  };
}
