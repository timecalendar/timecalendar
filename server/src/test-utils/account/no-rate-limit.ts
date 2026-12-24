import {
  RATE_LIMIT_STORAGE,
  type RateLimitRecord,
} from "@lyrolab/nest-shared/rate-limit"

const NEVER_BLOCKED: RateLimitRecord = {
  totalHits: 1,
  timeToExpire: 60,
  isBlocked: false,
  timeToBlockExpire: 0,
}

/**
 * The counts live in Redis for a minute, longer than a test. For the tests that
 * always use the same person, and are not about the limits.
 */
export const noRateLimit = {
  provide: RATE_LIMIT_STORAGE,
  useValue: { increment: () => Promise.resolve(NEVER_BLOCKED) },
}
