export class CustomError extends Error {
  payload: Record<string, unknown> | undefined

  constructor(message?: string, payload?: Record<string, unknown>) {
    super(message)

    this.name = "CustomError"
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, CustomError)
    }
    this.payload = payload
  }
}
