import { NestExpressApplication } from "@nestjs/platform-express"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import type { ClientVersionLimitName } from "modules/client-configuration/models/client-version-limit.entity"
import { ClientVersionLimitRepository } from "modules/client-configuration/repositories/client-version-limit.repository"
import { AccountSwitches } from "modules/client-configuration/services/account-switches.service"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

const IOS = "TimeCalendar/4.0.0 (ios; build=57; sync=1)"
const ANDROID = "TimeCalendar/4.0.0 (android)"
const WEB = "TimeCalendar/1.0.0 (web)"
const UNKNOWN = [undefined, "nonsense", "TimeCalendar/4.0.0 (toaster)"]

const NOTHING = {
  sync: { enabled: false, minimumVersion: null },
  signIn: { offered: false, minimumVersion: null },
  newAccounts: { enabled: false },
  repeat: { offered: false, minimumVersion: null },
}
const EVERYTHING = {
  sync: { enabled: true, minimumVersion: null },
  signIn: { offered: true, minimumVersion: null },
  newAccounts: { enabled: true },
  repeat: { offered: true, minimumVersion: null },
}

describe("GET /v1/client-configuration", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ imports: [ClientConfigurationModule] })
  })
  afterEach(() => jest.restoreAllMocks())

  const get = (client?: string) => {
    const sent = request(app.getHttpServer()).get("/v1/client-configuration")
    return (client ? sent.set("TimeCalendar-Client", client) : sent).expect(200)
  }

  const setLimit = (name: ClientVersionLimitName, version: string) =>
    app.get(DataSource).query(
      `INSERT INTO "client_version_limit" ("name", "minimumVersion")
       VALUES ($1, $2)`,
      [name, version],
    )

  it.each([IOS, WEB, ...UNKNOWN])(
    "offers nothing to %s without a row",
    async (client) => {
      const { body } = await get(client)
      expect(body).toEqual(NOTHING)
    },
  )

  it("can offer everything without a row, in local work", async () => {
    for (const flag of Object.values(FEATURE_FLAGS))
      jest.replaceProperty(flag, "defaultValue", true)
    const { body } = await get(IOS)
    expect(body).toEqual(EVERYTHING)
  })

  it("obeys a row that is off, whatever the default", async () => {
    for (const flag of Object.values(FEATURE_FLAGS))
      jest.replaceProperty(flag, "defaultValue", true)
    await setAccountSwitches({
      sync: false,
      signInPhone: false,
      signInWeb: false,
      newAccounts: false,
      repeatPhone: false,
      repeatWeb: false,
    })
    const { body } = await get(IOS)
    expect(body).toEqual(NOTHING)
  })

  it.each([IOS, ANDROID, WEB])("offers everything to %s", async (client) => {
    await setAccountSwitches()
    const { body } = await get(client)
    expect(body).toEqual(EVERYTHING)
  })

  it.each(UNKNOWN)(
    "never offers sign-in nor events that repeat to %s",
    async (client) => {
      await setAccountSwitches()
      const { body } = await get(client)
      expect(body).toEqual({
        ...EVERYTHING,
        signIn: { offered: false, minimumVersion: null },
        repeat: { offered: false, minimumVersion: null },
      })
    },
  )

  it("is kept for a minute, apart for each app", async () => {
    const { headers } = await get(IOS)
    expect(headers["cache-control"]).toBe("max-age=60")
    expect(headers.vary).toContain("TimeCalendar-Client")
  })

  it("turns sync off alone", async () => {
    await setAccountSwitches({ sync: false })
    const { body } = await get(IOS)
    expect(body).toEqual({
      ...EVERYTHING,
      sync: { enabled: false, minimumVersion: null },
    })
  })

  it("turns new accounts off alone", async () => {
    await setAccountSwitches({ newAccounts: false })
    const { body } = await get(IOS)
    expect(body).toEqual({ ...EVERYTHING, newAccounts: { enabled: false } })
  })

  it("turns sign-in off on the phones or on the website", async () => {
    await setAccountSwitches({ signInPhone: false })
    const offered = async (client: string) =>
      (await get(client)).body.signIn.offered
    expect(await offered(IOS)).toBe(false)
    expect(await offered(ANDROID)).toBe(false)
    expect(await offered(WEB)).toBe(true)
  })

  it("turns events that repeat off on the phones or on the website", async () => {
    await setAccountSwitches({ repeatPhone: false })
    const off = { offered: false, minimumVersion: null }
    expect((await get(IOS)).body).toEqual({ ...EVERYTHING, repeat: off })
    expect((await get(ANDROID)).body).toEqual({ ...EVERYTHING, repeat: off })
    expect((await get(WEB)).body).toEqual(EVERYTHING)

    await app.get(DataSource).query(`DELETE FROM "feature_flag"`)
    await setAccountSwitches({ repeatWeb: false })
    expect((await get(IOS)).body).toEqual(EVERYTHING)
    expect((await get(WEB)).body).toEqual({ ...EVERYTHING, repeat: off })
  })

  it("offers events that repeat without the account", async () => {
    await setAccountSwitches({
      sync: false,
      signInPhone: false,
      signInWeb: false,
      newAccounts: false,
    })
    for (const client of [IOS, WEB])
      expect((await get(client)).body).toEqual({
        ...NOTHING,
        repeat: EVERYTHING.repeat,
      })
  })

  it("gives the minimum versions", async () => {
    await setAccountSwitches()
    await setLimit("sync", "4.1.0")
    await setLimit("signIn", "4.2")
    await setLimit("repeat", "4.3.0")
    const { body } = await get(IOS)
    expect(body).toEqual({
      ...EVERYTHING,
      sync: { enabled: true, minimumVersion: "4.1.0" },
      signIn: { offered: true, minimumVersion: "4.2" },
      repeat: { offered: true, minimumVersion: "4.3.0" },
    })
  })

  it("coalesces concurrent reads of client version limits into one query", async () => {
    await setLimit("sync", "4.1.0")
    const repo = app.get(ClientVersionLimitRepository)
    const inner = (
      repo as unknown as { repository: { find: () => Promise<unknown> } }
    ).repository
    const spy = jest.spyOn(inner, "find")

    const results = await Promise.all([
      repo.findAll(),
      repo.findAll(),
      repo.findAll(),
    ])

    expect(spy).toHaveBeenCalledTimes(1)
    expect(results[0].get("sync")).toBe("4.1.0")
    expect(results[1]).toBe(results[0])
    expect(results[2]).toBe(results[0])
  })

  it.each(["v4.1.0", "", "4", "latest"])(
    "stops the phones, not the website, on the version %j",
    async (version) => {
      await setAccountSwitches()
      await setLimit("sync", version)
      await setLimit("signIn", version)
      await setLimit("repeat", version)
      expect((await get(IOS)).body).toEqual({
        sync: { enabled: false, minimumVersion: null },
        signIn: { offered: false, minimumVersion: null },
        newAccounts: { enabled: true },
        repeat: { offered: false, minimumVersion: null },
      })
      expect((await get(WEB)).body).toEqual(EVERYTHING)
    },
  )

  describe("the access to sync", () => {
    const access = (
      platform: "ios" | "android" | "web" | "unknown",
      version: string,
    ) => app.get(AccountSwitches).getSyncAccess({ platform, version })

    it("is paused with the switch, for everybody", async () => {
      await setAccountSwitches({ sync: false })
      expect(await access("ios", "4.0.0")).toBe("paused")
      expect(await access("web", "1.0.0")).toBe("paused")
    })

    it("needs no version without a limit", async () => {
      await setAccountSwitches()
      expect(await access("ios", "unknown")).toBe("allowed")
      expect(await access("unknown", "unknown")).toBe("allowed")
    })

    it.each([
      ["ios", "4.1.0", "allowed"],
      ["android", "4.1", "allowed"],
      ["ios", "4.10.0", "allowed"],
      ["ios", "4.0.9", "too_old"],
      ["android", "unknown", "too_old"],
      ["unknown", "unknown", "too_old"],
      ["web", "0.1.0", "allowed"],
      ["web", "unknown", "allowed"],
    ] as const)(
      "from 4.1.0, for %s %s: %s",
      async (platform, version, expected) => {
        await setAccountSwitches()
        await setLimit("sync", "4.1.0")
        expect(await access(platform, version)).toBe(expected)
      },
    )

    it("is paused for the phones on a mistake in the table", async () => {
      await setAccountSwitches()
      await setLimit("sync", "4.1.0 ")
      expect(await access("ios", "9.0.0")).toBe("paused")
      expect(await access("web", "1.0.0")).toBe("allowed")
    })
  })
})
