/**
 * Redis or the login server does not answer. It carries no cause: the errors of
 * their clients hold tokens and passwords, and an error can end in a log.
 */
export class UnavailableError extends Error {
  override name = "UnavailableError"

  constructor(service: "sessions" | "login server") {
    super(`The ${service} cannot be reached`)
  }
}
