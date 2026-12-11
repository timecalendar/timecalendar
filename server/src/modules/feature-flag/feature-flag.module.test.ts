import { Logger } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { OpenFeature } from "@openfeature/server-sdk"
import request from "lib/supertest"
import { FeatureFlagModule } from "modules/feature-flag/feature-flag.module"
import { featureFlagFactory } from "modules/feature-flag/factories/feature-flag.factory"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import {
  FLIPT_CONFIG,
  FliptConfig,
} from "modules/feature-flag/flipt/flipt-settings"
import { FeatureFlagService } from "modules/feature-flag/services/feature-flag.service"
import createTestApp from "test-utils/create-test-app"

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
    // First test of the file: the announcement is once per process.
    it("announces the fallback once, naming what is missing", async () => {
      await start({})
      await start({})

      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0][0]).toBe(
        "FLIPT_URL, FLIPT_ENVIRONMENT, FLIPT_TOKEN not set: feature flags are served by the local feature_flag table",
      )
    })

    it("serves flags from the local feature_flag table and never calls Flipt", async () => {
      await featureFlagFactory()
        .params({ key: FEATURE_FLAGS.exportGuidesV1.key, enabled: true })
        .create()
      const started = await start({ url: "", environment: "", token: "" })

      expect(OpenFeature.providerMetadata.name).toBe(
        "DatabaseFeatureFlagProvider",
      )
      expect(
        await started
          .get(FeatureFlagService)
          .isEnabled(FEATURE_FLAGS.exportGuidesV1),
      ).toBe(true)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it("falls back to the table when only part of Flipt is configured", async () => {
      await start({ ...flipt, token: "" })

      expect(OpenFeature.providerMetadata.name).toBe(
        "DatabaseFeatureFlagProvider",
      )
    })
  })

  describe("with Flipt", () => {
    it("evaluates against the configured Flipt environment", async () => {
      fetchSpy.mockResolvedValue(
        json(200, { key: "export-guides-v1", value: true, reason: "DEFAULT" }),
      )
      const started = await start(flipt)

      expect(OpenFeature.providerMetadata.name).toBe(
        "OpenFeature Remote Evaluation Protocol Server (cached)",
      )
      expect(
        await started
          .get(FeatureFlagService)
          .isEnabled(FEATURE_FLAGS.exportGuidesV1),
      ).toBe(true)
      const [request] = fetchSpy.mock.calls[0] as [Request]
      expect(request.url).toBe(
        "http://flipt.test:8080/ofrep/v1/evaluate/flags/export-guides-v1",
      )
      expect(request.headers.get("x-flipt-environment")).toBe(
        "timecalendar-test",
      )
      expect(warn).not.toHaveBeenCalled()
    })

    it("makes Flipt the only source: a flag missing there ignores the table", async () => {
      await featureFlagFactory()
        .params({ key: "table-only-flag", enabled: true })
        .create()
      fetchSpy.mockResolvedValue(
        json(404, { key: "table-only-flag", errorCode: "FLAG_NOT_FOUND" }),
      )
      const started = await start(flipt)

      const { body } = await request(started)
        .get("/feature-flags/evaluate?keys=table-only-flag")
        .expect(200)

      expect(body).toEqual({ "table-only-flag": false })
    })

    it("starts even when Flipt is down, and serves defaults", async () => {
      fetchSpy.mockRejectedValue(new TypeError("fetch failed"))
      const started = await start(flipt)

      expect(
        await started
          .get(FeatureFlagService)
          .isEnabled(FEATURE_FLAGS.exportGuidesV1),
      ).toBe(false)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })
  })
})
