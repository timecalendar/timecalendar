import { RecordedRequest, send } from "installed-versions/exchange"
import flutter310 from "installed-versions/flutter-3.1.0/reads"
import phone400 from "installed-versions/phone-4.0.0/reads"
import {
  InstalledVersion,
  judge,
  pathsOf,
  readBody,
  routeOf,
} from "installed-versions/reads"
import { recordingsOf } from "installed-versions/recordings"
import { openWorld } from "installed-versions/world"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"

/**
 * Sends the recorded requests of each installed app to the server of this commit
 * and reads the answers the way that app does. See server/README.md.
 */
const VERSIONS: InstalledVersion[] = [flutter310, phone400]

const ANYWHERE = { strict: false }

describe("installed versions", () => {
  let world: Awaited<ReturnType<typeof openWorld>>

  beforeAll(async () => {
    world = await openWorld()
  })
  beforeEach(() => world.seed())

  /**
   * The table of switches is empty, so all of them are off, and the login server
   * does not answer. Asking either would tie the timetable of everybody to the
   * accounts of some.
   */
  const watchAccounts = () => [
    jest.spyOn(world.app.get(FeatureFlagService, ANYWHERE), "evaluateFlag"),
    jest.spyOn(world.app.get(AccountTokenVerifier, ANYWHERE), "verify"),
  ]

  /**
   * Two values of a guide request come from an earlier answer: the version of
   * the guides from the list of schools, and the ETag from the same guide. They
   * change each time the guides do, so they are read again, as the app would.
   */
  const renew = async (request: RecordedRequest): Promise<RecordedRequest> => {
    if (!request.path.startsWith("/v1/export-guides")) return request
    let path = request.path
    if (path.includes("catalogueVersion=")) {
      const schools = await send(world.url, {
        method: "GET",
        path: "/schools",
        headers: {},
      })
      const { exportGuide } = (
        schools.body as {
          schools: { exportGuide: { catalogueVersion: string } }[]
        }
      ).schools[0]
      path = path.replace(
        /catalogueVersion=[^&]*/,
        `catalogueVersion=${encodeURIComponent(exportGuide.catalogueVersion)}`,
      )
    }
    if (!request.headers["if-none-match"]) return { ...request, path }
    const guide = await send(world.url, { method: "GET", path, headers: {} })
    return {
      ...request,
      path,
      headers: { ...request.headers, "if-none-match": guide.headers["etag"] },
    }
  }

  describe.each(VERSIONS)("$name", (version) => {
    const recordings = recordingsOf(version.name)

    it.each(Object.keys(version.routes))(
      "has a recording that shows every field it reads: %s",
      (route) => {
        const answers = recordings
          .filter(
            ({ recording }) => routeOf(version, recording.request) === route,
          )
          .map(({ recording }) => recording.answer)
        expect(answers).not.toEqual([])

        const { answer } = version.routes[route]
        if (!answer) return
        const seen = answers
          .filter(({ status }) => status < 300)
          .flatMap(({ body }) => [...readBody(answer, body).seen])
        const neverShown = pathsOf(answer).filter(
          (path) => !seen.includes(path),
        )
        expect(neverShown).toEqual([])
      },
    )

    it.each(recordings)("can still use: $name", async ({ recording }) => {
      const route = routeOf(version, recording.request)
      if (!route)
        throw new Error(
          `${recording.request.method} ${recording.request.path} is not in the routes of ${version.name}`,
        )
      const accounts = watchAccounts()
      const answer = await send(world.url, await renew(recording.request))
      for (const spy of accounts) expect(spy).not.toHaveBeenCalled()

      const refused = version.refuses?.(route, answer)
      const lines = refused
        ? [refused]
        : judge(version.routes[route], recording.answer, answer)
      if (lines.length > 0)
        throw new Error(
          [
            `${version.name} cannot use ${route} any more:`,
            ...lines.map((line) => `  - ${line}`),
            "Installed apps cannot be corrected. See server/README.md.",
          ].join("\n"),
        )
    })
  })
})
