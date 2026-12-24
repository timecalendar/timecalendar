const A_MINUTE = 60_000

/**
 * Of one person, for the routes about their account. A screen reads the state
 * often, and a person starts or leaves an account a few times in their life:
 * each of these requests may lock a row or ask the login server.
 *
 * On a route, the line of the limit is above the one of the token check. A
 * decorator below runs first, and the limiter needs the person.
 */
export const ACCOUNT_RATE_LIMITS = {
  read: { name: "account", limit: 60, ttl: A_MINUTE },
  start: { name: "account-start", limit: 10, ttl: A_MINUTE },
  delete: { name: "account-delete", limit: 10, ttl: A_MINUTE },
  signOutOthers: { name: "sign-out-others", limit: 10, ttl: A_MINUTE },
}
