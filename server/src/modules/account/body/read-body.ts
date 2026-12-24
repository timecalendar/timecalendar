import {
  json,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express"
import { AccountException } from "modules/account/errors/account.exception"

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "status" in error
    ? Number(error.status)
    : 500

/**
 * Reads the body of the routes of accounts and sync. It runs before their guards
 * and filters, so it gives our shape to its own errors. The reader of the other
 * routes repeats a piece of the body in its error.
 *
 * `limit` counts the bytes once unpacked: `1mb` is 1,048,576.
 *
 * Mount it after CORS: a browser hides an error answered without its headers.
 */
export const readBody = (limit: string): RequestHandler => {
  // Whatever its type: another reader would answer in another shape.
  const read = json({ limit, type: () => true })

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
