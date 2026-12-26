import type { ClientConfiguration } from "@timecalendar/client-core/sync"
import { http, HttpResponse } from "msw"
import { server } from "@/test/msw"

const CLOSED = { enabled: false, offered: false, minimumVersion: null }
const NOTHING_OFFERED: ClientConfiguration = {
  sync: CLOSED,
  signIn: CLOSED,
  newAccounts: CLOSED,
  repeat: { offered: false, minimumVersion: null },
}

/**
 * Our API offers nothing: neither an account nor "Répéter". The page of the calendar asks
 * it as soon as it opens. For a `beforeEach`: the answer goes away after each test.
 */
export const answerNothingOffered = () =>
  server.use(
    http.get("*/v1/client-configuration", () =>
      HttpResponse.json(NOTHING_OFFERED),
    ),
  )
