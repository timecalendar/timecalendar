import { Controller, Get, Module, Post } from "@nestjs/common"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { Test } from "@nestjs/testing"
import configureMainApp from "config/configure-main-app"
import type { NextFunction, Request, Response } from "express"
import request from "lib/supertest"
import {
  CLIENT_HEADER,
  countClientRequests,
  parseClient,
} from "./client-requests"
import meter from "./meter"

// A spy, not jest.mock: setup-tests.ts has already loaded the real meter.
const add = jest.fn()
beforeEach(() => {
  jest.spyOn(meter, "createCounter").mockReturnValue({ add })
})

const UNKNOWN = { platform: "unknown", version: "unknown" }

describe("parseClient", () => {
  it.each([
    [
      "TimeCalendar/4.0.0 (ios; build=57; channel=production)",
      { platform: "ios", version: "4.0.0" },
    ],
    [
      "TimeCalendar/4.1.0 (android; build=57; sync=1; what is this; a=b=c)",
      { platform: "android", version: "4.1.0" },
    ],
    ["TimeCalendar/0.1.0 (web)", { platform: "web", version: "0.1.0" }],
    [
      "TimeCalendar/4.0.0 (toaster; build=1)",
      { platform: "unknown", version: "4.0.0" },
    ],
    ["TimeCalendar/4.0.0", { platform: "unknown", version: "4.0.0" }],
    ["TimeCalendar/4.0.0 ()", { platform: "unknown", version: "4.0.0" }],
    [
      "TimeCalendar/unknown (ios; channel=preview)",
      { platform: "ios", version: "unknown" },
    ],
    [
      "TimeCalendar/4.0.0-student-42 (ios)",
      { platform: "ios", version: "unknown" },
    ],
  ])("reads %s", (header, expected) => {
    expect(parseClient(header)).toEqual(expected)
  })

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["another app", "Dart/3.9 (dart:io)"],
    ["sent twice", "TimeCalendar/4.0.0 (ios), TimeCalendar/4.0.0 (ios)"],
    ["very long", `TimeCalendar/4.0.0 (ios; x=${"a".repeat(10_000)})`],
    ["never closed", `TimeCalendar/4.0.0 (${"(".repeat(200)}`],
  ])("counts a header that is %s as unknown", (_case, header) => {
    expect(parseClient(header)).toEqual(UNKNOWN)
  })
})

it("keeps a bounded number of series when a caller invents values", () => {
  const count = countClientRequests()
  const next: NextFunction = jest.fn()
  const send = (header: string) =>
    count(
      { path: "/things", get: () => header } as unknown as Request,
      {} as Response,
      next,
    )
  const real = "TimeCalendar/4.0.0 (ios; build=57; channel=production)"
  const platforms = ["ios", "android", "web", "toaster"]

  send(real)
  for (let i = 0; i < 4_000; i++) {
    const version = `${i % 1_000}.${i}.0`.slice(0, 7)
    send(`TimeCalendar/${version} (${platforms[i % 4]}; build=${i}; c=${i})`)
    send(`TimeCalendar/9.0.0 (invented-${i})`)
  }

  const series = new Set(
    add.mock.calls.map(([, labels]) => JSON.stringify(labels)),
  )
  // 100 pairs, then 100 release lines, `other` or `unknown` for each of the four
  // platforms.
  expect(series.size).toBeLessThanOrEqual(100 + 102 * platforms.length)
  expect(series).toContain('{"platform":"web","version":"other"}')
  for (const [, labels] of add.mock.calls) {
    expect(Object.keys(labels)).toEqual(["platform", "version"])
  }
  expect(next).toHaveBeenCalledTimes(8_001)

  // A version seen before the flood keeps its own series.
  send(real)
  expect(add).toHaveBeenLastCalledWith(1, { platform: "ios", version: "4.0.0" })

  // A real version first seen after it still counts, by release line.
  send("TimeCalendar/4.2.1 (android; build=80; channel=production)")
  expect(add).toHaveBeenLastCalledWith(1, {
    platform: "android",
    version: "4.2.x",
  })
})

@Controller()
class ProbeController {
  @Get(["things", "health", "health/live"])
  read() {
    return { ok: true }
  }

  @Post("things")
  create() {
    return { ok: true }
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe("client requests over HTTP", () => {
  let app: NestExpressApplication

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile()
    app = module.createNestApplication<NestExpressApplication>()
    configureMainApp(module, app)
    await app.init()
  })

  afterEach(() => app.close())

  const get = (header?: string, path = "/things") => {
    const call = request(app).get(path)
    return header === undefined ? call : call.set(CLIENT_HEADER, header)
  }

  it("counts a request by platform and version only", async () => {
    await get("TimeCalendar/4.0.0 (ios; build=57; channel=production)").expect(
      200,
    )

    expect(add.mock.calls).toEqual([[1, { platform: "ios", version: "4.0.0" }]])
  })

  it("answers a request whose header is missing or strange", async () => {
    await get().expect(200)
    await get("").expect(200)
    await get("%%% (((").expect(200)
    await get(`TimeCalendar/${"9".repeat(4_000)}`).expect(200)

    expect(add.mock.calls).toEqual(Array(4).fill([1, UNKNOWN]))
  })

  it("answers a request that cannot be counted", async () => {
    add.mockImplementationOnce(() => {
      throw new Error("no metrics")
    })

    await get("TimeCalendar/4.0.0 (ios)").expect(200)

    expect(add).toHaveBeenCalledTimes(1)
  })

  it("does not count health probes", async () => {
    await get(undefined, "/health").expect(200)
    await get(undefined, "/health/live").expect(200)
    await get(undefined, "/HEALTH/LIVE").expect(200)

    expect(add).not.toHaveBeenCalled()
  })

  describe("CORS", () => {
    const preflight = (method: string, headers: string) =>
      request(app)
        .options("/things")
        .set("Origin", "https://any-site.example")
        .set("Access-Control-Request-Method", method)
        .set("Access-Control-Request-Headers", headers)

    // The answer of the server before the client header existed, plus its age.
    it.each([
      ["GET", "timecalendar-client"],
      ["POST", "content-type,timecalendar-client"],
      ["POST", "content-type"],
      ["PATCH", "authorization,content-type,x-anything"],
    ])("allows a %s with %s for two hours", async (method, headers) => {
      const response = await preflight(method, headers).expect(204)

      expect(response.headers).toMatchObject({
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET,HEAD,PUT,PATCH,POST,DELETE",
        "access-control-allow-headers": headers,
        "access-control-max-age": "7200",
      })
      expect(add).not.toHaveBeenCalled()
    })

    it("lets any origin read the answer, with and without the header", async () => {
      for (const header of [undefined, "TimeCalendar/0.1.0 (web)"]) {
        const response = await get(header).set(
          "Origin",
          "https://any-site.example",
        )
        expect(response.status).toBe(200)
        expect(response.headers["access-control-allow-origin"]).toBe("*")
      }
    })
  })
})
