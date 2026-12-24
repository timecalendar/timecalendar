import {
  json,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express"
import { AccountException } from "modules/account/errors/account.exception"

/** 1,048,576 bytes, once unpacked. The reader of the other routes stops at 100 kB. */
const LIMIT = "1mb"

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "status" in error
    ? Number(error.status)
    : 500

/**
 * Reads the body of `POST /v1/sync`. It runs before the guards and the filters
 * of the route, so it gives our shape to its own errors.
 *
 * Mount it after CORS: a browser hides an error answered without its headers.
 */
export const readSyncBody = (): RequestHandler => {
  // Whatever its type: another reader would answer in another shape.
  const read = json({ limit: LIMIT, type: () => true })

  return (req: Request, res: Response, next: NextFunction) =>
    read(req, res, (error?: unknown) => {
      if (!error) return next()
      const status = statusOf(error)
      if (status >= 500) return next(error)
      const answer = new AccountException(
        status === 413 ? "TOO_LARGE" : "INVALID_REQUEST",
      )
      res.status(answer.getStatus()).json(answer.getResponse())
    })
}
