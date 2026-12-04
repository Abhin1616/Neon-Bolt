import { Request, Response, NextFunction } from "express";
import { v4 as uuidv4 } from "uuid";

export const userIdMiddleware = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  let userId = req.headers["x-user-id"] as string | undefined;

  if (!userId) {
    userId = uuidv4();
    (req.headers as any)["x-user-id"] = userId;
  }

  req.userId = userId;
  next();
};

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}
