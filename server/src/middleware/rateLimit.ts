import { Request, Response, NextFunction } from "express";

// In-memory store for rate limiting.
// Key: sessionId. Value: { orderCount, checkoutStarts: number[], lastActivity: number }
// Note: In-memory store does not survive restarts or scale across instances.
// For production, replace with Redis.
const sessionStore = new Map<
  string,
  { orderCount: number; checkoutStarts: number[]; lastActivity: number }
>();

const MAX_ORDERS_PER_SESSION = 5;
const MAX_CHECKOUT_STARTS_PER_HOUR = 10;
const SESSION_TTL_MS = 60 * 60 * 24 * 30; // 30 days

function cleanupSessions() {
  const now = Date.now();
  for (const [sessionId, data] of sessionStore.entries()) {
    if (now - data.lastActivity > SESSION_TTL_MS) {
      sessionStore.delete(sessionId);
    }
  }
}

// Run cleanup every 10 minutes
setInterval(cleanupSessions, 10 * 60 * 1000);

export function getSessionData(sessionId: string) {
  let data = sessionStore.get(sessionId);
  if (!data) {
    data = { orderCount: 0, checkoutStarts: [], lastActivity: Date.now() };
    sessionStore.set(sessionId, data);
  }
  data.lastActivity = Date.now();
  return data;
}

export function getOrderCount(sessionId: string): number {
  return getSessionData(sessionId).orderCount;
}

export function incrementOrderCount(sessionId: string): void {
  const data = getSessionData(sessionId);
  data.orderCount += 1;
}

export function canStartCheckout(sessionId: string): { allowed: boolean; retryAfter?: number } {
  const data = getSessionData(sessionId);
  const now = Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;

  // Remove old checkout starts
  data.checkoutStarts = data.checkoutStarts.filter((t) => t > oneHourAgo);

  if (data.checkoutStarts.length >= MAX_CHECKOUT_STARTS_PER_HOUR) {
    const oldest = Math.min(...data.checkoutStarts);
    const retryAfter = oldest + 60 * 60 * 1000 - now;
    return { allowed: false, retryAfter: Math.max(retryAfter, 0) };
  }

  data.checkoutStarts.push(now);
  return { allowed: true };
}

export const orderRateLimitMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const sessionId = req.sessionId;
  if (!sessionId) {
    res.status(400).json({ error: "Missing session" });
    return;
  }

  const data = getSessionData(sessionId);
  if (data.orderCount >= MAX_ORDERS_PER_SESSION) {
    res.status(429).json({
      error: "Order limit reached",
      message: "You have reached the maximum of 5 orders per session.",
    });
    return;
  }

  next();
};

export const checkoutRateLimitMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const sessionId = req.sessionId;
  if (!sessionId) {
    res.status(400).json({ error: "Missing session" });
    return;
  }

  const result = canStartCheckout(sessionId);
  if (!result.allowed) {
    res.status(429).json({
      error: "Too many checkout attempts",
      message: "Please wait before starting another checkout.",
      retryAfter: result.retryAfter,
    });
    return;
  }

  next();
};

export { MAX_ORDERS_PER_SESSION, sessionStore };

declare global {
  namespace Express {
    interface Request {
      sessionId?: string;
    }
  }
}
