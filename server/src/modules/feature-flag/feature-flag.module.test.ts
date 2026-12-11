import { Logger } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { OpenFeature } from "@openfeature/server-sdk"
import request from "lib/supertest"
import { FeatureFlagModule } from "modules/feature-flag/feature-flag.module"
import { featureFlagFactory } from "modules/feature-flag/factories/feature-flag.factory"
import {
  FLIPT_CONFIG,
  FliptConfig,
} from "modules/feature-flag/flipt/flipt-settings"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"
import createTestApp from "test-utils/create-test-app"

// The production registry may be empty; these tests need one registered flag.
jest.mock("modules/feature-flag/feature-flags", () => ({
  ...jest.requireActual("modules/feature-flag/feature-flags"),
  FEATURE_FLAGS: { demoFlag: { key: "demo-flag", defaultValue: false } },
  REGISTERED_FLAGS: [{ key: "demo-flag", defaultValue: false }],
  REGISTERED_FLAG_KEYS: new Set(["demo-flag"]),
}))

const DEMO_FLAG = { key: "demo-flag", defaultValue: false } as const

const flipt: FliptConfig = {
  url: "http://flipt.test:8080",
  environment: "timecalendar-test",
  token: "secret-token",
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

describe("FeatureFlagModule", () => {
  let fetchSpy: jest.SpyInstance
  let warn: jest.SpyInstance

  // Apps are closed after the file by setup-tests (clearNestTestApps).
  const start = (config: FliptConfig): Promise<NestExpressApplication> =>
    createTestApp(
      { imports: [FeatureFlagModule] },
      { overrides: [{ provide: FLIPT_CONFIG, useValue: config }] },
    )

  // With Flipt, startup evaluates the registered flags without waiting; the
  // tests wait for it so no request outlives them.
  const startFlipt = async (config: FliptConfig = flipt) => {
    const started = await start(config)
    await started.get(FeatureFlagModule).warmedUp
    return started
  }

  // A fresh Response per call: a body can only be read once.
  const fliptAnswers = (status: number, body: unknown) =>
    fetchSpy.mockImplementation(async () => json(status, body))

  const warnings = () => warn.mock.calls.map(([message]) => String(message))

  beforeEach(() => {
    // Installed before the app starts: the OFREP provider binds fetch when it
    // is built, during module init.
    fetchSpy = jest.spyOn(globalThis, "fetch")
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await OpenFeature.clearProviders()
  })

  describe("without Flipt", () => {
    it("says once at startup why it falls back to the table", async () => {
      await start({})

      expect(warnings()).toEqual([
        "FLIPT_URL is not set; FLIPT_ENVIRONMENT is not set; FLIPT_TOKEN is not set: feature flags are served by the local feature_flag table",
      ])
    })

    it("serves flags from the local feature_flag table and never calls Flipt", async () => {
      await featureFlagFactory()
        .params({ key: DEMO_FLAG.key, enabled: true })
        .create()
      const started = await start({ url: "", environment: "", token: "" })

      expect(OpenFeature.providerMetadata.name).toBe(
        "DatabaseFeatureFlagProvider",
      )
      expect(await started.get(FeatureFlagService).isEnabled(DEMO_FLAG)).toBe(
        true,
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it("falls back to the table when only part of Flipt is configured", async () => {
      await start({ ...flipt, token: "" })

      expect(OpenFeature.providerMetadata.name).toBe(
        "DatabaseFeatureFlagProvider",
      )
    })

    it("falls back to the table instead of failing startup on an invalid URL", async () => {
      await start({ ...flipt, url: "flipt.test:8080" })

      expect(OpenFeature.providerMetadata.name).toBe(
        "DatabaseFeatureFlagProvider",
      )
      expect(warnings()).toEqual([
        "FLIPT_URL is not an http(s) base URL (no credentials, query or fragment): feature flags are served by the local feature_flag table",
      ])
    })
  })

  describe("with Flipt", () => {
    it("evaluates against the configured Flipt environment", async () => {
      fliptAnswers(200, {
        key: "demo-flag",
        value: true,
        reason: "DEFAULT",
      })
      const started = await startFlipt()

      expect(OpenFeature.providerMetadata.name).toBe(
        "OpenFeature Remote Evaluation Protocol Server (cached)",
      )
      expect(await started.get(FeatureFlagService).isEnabled(DEMO_FLAG)).toBe(
        true,
      )
      const [request] = fetchSpy.mock.calls[0] as [Request]
      expect(request.url).toBe(
        "http://flipt.test:8080/ofrep/v1/evaluate/flags/demo-flag",
      )
      expect(request.headers.get("x-flipt-environment")).toBe(
        "timecalendar-test",
      )
      expect(warnings()).toEqual([])
    })

    it("answers the anonymous endpoint from Flipt for registered flags only", async () => {
      fliptAnswers(200, {
        key: "demo-flag",
        value: true,
        reason: "DEFAULT",
      })
      const started = await startFlipt()

      const { body } = await request(started)
        .get("/feature-flags/evaluate?keys=demo-flag,made-up-1,made-up-2")
        .expect(200)

      expect(body).toEqual({
        "demo-flag": true,
        "made-up-1": false,
        "made-up-2": false,
      })
      // The warm-up request only: the answer is cached, made-up keys never go.
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    it("makes Flipt the only source: a flag missing there ignores the table", async () => {
      await featureFlagFactory()
        .params({ key: DEMO_FLAG.key, enabled: true })
        .create()
      // Flipt's exact answer for a flag the environment lacks.
      fliptAnswers(404, {
        key: "demo-flag",
        errorCode: "FLAG_NOT_FOUND",
        errorDetails: "flag was not found demo-flag",
      })
      const started = await startFlipt()

      const { body } = await request(started)
        .get("/feature-flags/evaluate?keys=demo-flag")
        .expect(200)

      expect(body).toEqual({ "demo-flag": false })
      // Reported at startup, by the warm-up.
      expect(warnings()).toEqual([
        "OpenFeature Remote Evaluation Protocol Server does not define demo-flag (flag was not found demo-flag): serving its default",
      ])
    })

    it("reports an environment Flipt does not have, with its HTTP status", async () => {
      // Flipt's exact answer for an unknown X-Flipt-Environment: no `key`, so
      // OFREP treats it as a failed request rather than a missing flag.
      fliptAnswers(404, {
        errorCode: "FLAG_NOT_FOUND",
        errorDetails:
          'failed to get environment "timecalendar-tset" from context: environment: "timecalendar-tset" not found',
      })

      await startFlipt({ ...flipt, environment: "timecalendar-tset" })

      expect(warnings()).toHaveLength(1)
      expect(warnings()[0]).toContain("cannot evaluate flags")
      expect(warnings()[0]).toContain("HTTP 404")
    })

    it("starts even when Flipt is down, and serves defaults", async () => {
      fetchSpy.mockRejectedValue(new TypeError("fetch failed"))
      const started = await startFlipt()

      expect(await started.get(FeatureFlagService).isEnabled(DEMO_FLAG)).toBe(
        false,
      )
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
  })
})
