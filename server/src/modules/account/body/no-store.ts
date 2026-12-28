import type { NextFunction, Request, Response } from "express"

/**
 * No cache keeps an answer about one student, errors included. It runs before
 * the guards, which refuse some requests before any route sees them.
 */
export const noStore =
  () => (_: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store")
    res.setHeader("CDN-Cache-Control", "no-store")
    next()
  }
