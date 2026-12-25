const A_MINUTE = 60_000

/**
 * Of one person, for the routes about their account. A screen reads the state
 * often, and a person starts or leaves an account a few times in their life:
 * each of these requests may lock a row or ask the login server.
 *
 * The limiter needs the person, so it runs after the token check.
 * `@NamedAccountRoute()` takes the limit and puts the two in order. With
 * `@SignedInRoute()`, write the line of `@RateLimit()` above it: a decorator
 * below runs first.
 */
export const ACCOUNT_RATE_LIMITS = {
  read: { name: "account", limit: 60, ttl: A_MINUTE },
  start: { name: "account-start", limit: 10, ttl: A_MINUTE },
  delete: { name: "account-delete", limit: 10, ttl: A_MINUTE },
  signOutOthers: { name: "sign-out-others", limit: 10, ttl: A_MINUTE },
}
