import { createServerFn } from "@tanstack/react-start"
import { readWebOffer } from "@/lib/clientConfiguration.server"

/** The page of the support waits for it. */
const PATIENCE_MS = 2_000

/**
 * Whether the website shows "Répéter" on an event without a rule: the switch of our API,
 * off while nothing is known. A POST: nothing on the way keeps the answer.
 */
export const readIsRepeatOffered = createServerFn({ method: "POST" }).handler(
  async (): Promise<boolean> =>
    (await readWebOffer({ timeout: PATIENCE_MS })).repeat,
)
