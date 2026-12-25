import { getPerson } from "@timecalendar/client-core/sync"

import { readClaims } from "./id-token"
import type { NoToken, PhoneSession } from "./phone-session"

/**
 * `getPerson` of who is signed in, for our server. The phone forgets it once the student
 * has joined, and the token of the session still says it.
 */
export async function readPerson(
  session: Pick<PhoneSession, "getAccessToken">,
): Promise<{ readonly status: "person"; readonly person: string } | NoToken> {
  const answer = await session.getAccessToken()
  if (answer.status !== "token") return answer
  const { iss, sub } = readClaims(answer.token) ?? {}
  return typeof iss === "string" && typeof sub === "string"
    ? { status: "person", person: getPerson(iss, sub) }
    : { status: "later" }
}
