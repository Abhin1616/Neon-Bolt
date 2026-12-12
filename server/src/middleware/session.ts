import { Request, Response, NextFunction } from "express";
import { v4 as uuidv4 } from "uuid";

const SESSION_COOKIE_NAME = "guest_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export function sessionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  let sessionId = req.cookies[SESSION_COOKIE_NAME] as string | undefined;

  if (!sessionId) {
    sessionId = uuidv4();
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_MAX_AGE,
      path: "/",
    });
  }

  req.sessionId = sessionId;
  next();
}

declare global {
  namespace Express {
    interface Request {
      sessionId?: string;
    }
  }
}
