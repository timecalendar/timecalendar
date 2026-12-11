import { Logger } from "@nestjs/common"
import {
  ErrorCode,
  EvaluationContext,
  Provider,
  ResolutionDetails,
  StandardResolutionReasons,
} from "@openfeature/server-sdk"
import { CachingProvider } from "modules/feature-flag/providers/caching.provider"

const TTL_MS = 5_000
const KNOWN_FLAGS: ReadonlySet<string> = new Set([
  "flag",
  "flag-a",
  "flag-b",
  "missing",
  ..."abcde",
])

const sdkLogger = {
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}

const answer = (
  value: boolean,
  reason: string = StandardResolutionReasons.TARGETING_MATCH,
): ResolutionDetails<boolean> => ({ value, reason })

const buildInner = () => {
  const resolveBooleanEvaluation = jest.fn<
    Promise<ResolutionDetails<boolean>>,
    [string, boolean, EvaluationContext]
  >()
  const resolveStringEvaluation = jest.fn<
    Promise<ResolutionDetails<string>>,
    [string, string, EvaluationContext]
  >()
  const onClose = jest.fn(async () => undefined)
  const inner: Provider = {
    metadata: { name: "Fake remote" },
    runsOn: "server",
    resolveBooleanEvaluation,
    resolveStringEvaluation,
    resolveNumberEvaluation: jest.fn(),
    resolveObjectEvaluation: jest.fn(),
    onClose,
  }
  return { inner, resolveBooleanEvaluation, resolveStringEvaluation, onClose }
}

describe("CachingProvider", () => {
  let now: number
  let warn: jest.SpyInstance
  let log: jest.SpyInstance

  const build = (maxEntries = 100) => {
    const fake = buildInner()
    const provider = new CachingProvider(fake.inner, {
      ttlMs: TTL_MS,
      maxEntries,
      knownFlagKeys: KNOWN_FLAGS,
      now: () => now,
    })
    const evaluate = (flagKey = "flag", context: EvaluationContext = {}) =>
      provider.resolveBooleanEvaluation(flagKey, false, context, sdkLogger)
    return { ...fake, provider, evaluate }
  }

  beforeEach(() => {
    now = 1_000_000
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
    log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("reuses an answer for one TTL, then asks again", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce(answer(false))

    expect(await evaluate()).toEqual(answer(true))
    now += TTL_MS - 1
    expect(await evaluate()).toEqual(answer(true))
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)

    now += 1
    expect(await evaluate()).toEqual(answer(false))
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(2)
  })

  it("never serves one context's answer to another", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockImplementation(async (_key, _default, ctx) =>
      answer(ctx.targetingKey === "calendar-a"),
    )

    expect((await evaluate("flag", { targetingKey: "calendar-a" })).value).toBe(
      true,
    )
    expect((await evaluate("flag", { targetingKey: "calendar-b" })).value).toBe(
      false,
    )
    expect((await evaluate("flag", { targetingKey: "calendar-a" })).value).toBe(
      true,
    )
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(2)
  })

  it("shares one entry between equal contexts written in a different order", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockResolvedValue(answer(true))

    await evaluate("flag", { targetingKey: "a", school: "esiee" })
    await evaluate("flag", { school: "esiee", targetingKey: "a" })

    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)
  })

  it("keeps flags, value types and default values apart", async () => {
    const {
      provider,
      evaluate,
      resolveBooleanEvaluation,
      resolveStringEvaluation,
    } = build()
    resolveBooleanEvaluation.mockResolvedValue(answer(true))
    resolveStringEvaluation.mockResolvedValue({ value: "b", reason: "SPLIT" })

    await evaluate("flag-a")
    await evaluate("flag-b")
    await provider.resolveBooleanEvaluation("flag-a", true, {}, sdkLogger)
    const variant = await provider.resolveStringEvaluation(
      "flag-a",
      "a",
      {},
      sdkLogger,
    )

    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(3)
    expect(resolveStringEvaluation).toHaveBeenCalledTimes(1)
    expect(variant.value).toBe("b")
  })

  it("sends concurrent evaluations of one entry as a single request", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    let release!: (details: ResolutionDetails<boolean>) => void
    resolveBooleanEvaluation.mockReturnValue(
      new Promise((resolve) => (release = resolve)),
    )

    const pending = Promise.all([evaluate(), evaluate(), evaluate()])
    release(answer(true))

    expect((await pending).map((details) => details.value)).toEqual([
      true,
      true,
      true,
    ])
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)
  })

  it("never asks the source about a key outside the known flags", async () => {
    const { provider, resolveBooleanEvaluation } = build()

    const details = await provider.resolveBooleanEvaluation(
      "attacker-chosen",
      true,
      {},
      sdkLogger,
    )

    expect(details).toMatchObject({
      value: true,
      errorCode: ErrorCode.FLAG_NOT_FOUND,
    })
    expect(resolveBooleanEvaluation).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it("caches FLAG_NOT_FOUND like any answer, and logs the missing flag once until it exists", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    const notFound: ResolutionDetails<boolean> = {
      value: false,
      reason: StandardResolutionReasons.ERROR,
      errorCode: ErrorCode.FLAG_NOT_FOUND,
      errorMessage: "flag was not found missing",
    }
    resolveBooleanEvaluation
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce(notFound)

    expect(await evaluate("missing")).toEqual(notFound)
    expect(await evaluate("missing")).toEqual(notFound)
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)
    now += TTL_MS
    await evaluate("missing")
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toBe(
      "Fake remote does not define missing (flag was not found missing): serving its default",
    )

    now += TTL_MS
    expect(await evaluate("missing")).toEqual(answer(true))
    now += TTL_MS
    await evaluate("missing")
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it("keeps the last answer through an error code that is not an answer about the flag", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce({
        value: false,
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.PROVIDER_FATAL,
      })

    await evaluate()
    now += TTL_MS

    expect(await evaluate()).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
  })

  it("serves the last answer as STALE when the source fails, and backs off one TTL", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED"))
      .mockResolvedValueOnce(answer(false))

    await evaluate()
    now += TTL_MS

    expect(await evaluate()).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
    now += TTL_MS - 1
    expect(await evaluate()).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(2)

    now += 1
    expect(await evaluate()).toEqual(answer(false))
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(3)
  })

  it("treats a GENERAL error answer (a Flipt 500) as a failure, not as the flag's value", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce({
        value: false,
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.GENERAL,
        errorMessage: "internal error",
      })

    await evaluate()
    now += TTL_MS

    expect(await evaluate()).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("internal error")
  })

  it("backs off a full TTL after a failure, however long the failure took", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockImplementation(async () => {
      now += 2_000
      throw new Error("This signal is timeout in 2000ms")
    })

    await expect(evaluate()).rejects.toThrow("timeout")
    now += TTL_MS - 1
    await expect(evaluate()).rejects.toThrow("timeout")
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)

    now += 1
    await expect(evaluate()).rejects.toThrow("timeout")
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(2)
  })

  it("rejects when the source fails before ever answering, without retrying within the TTL", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    const failure = new Error("This signal is timeout in 2000ms")
    resolveBooleanEvaluation.mockRejectedValue(failure)

    await expect(evaluate()).rejects.toBe(failure)
    await expect(evaluate()).rejects.toBe(failure)
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(1)

    now += TTL_MS
    await expect(evaluate()).rejects.toBe(failure)
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(2)
  })

  it("logs an outage once and its recovery once, not once per evaluation", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockRejectedValue(
      new Error("connect ECONNREFUSED"),
    )

    for (const flag of ["a", "b", "c"]) await evaluate(flag).catch(() => {})
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("ECONNREFUSED")

    now += TTL_MS
    resolveBooleanEvaluation.mockResolvedValue(answer(true))
    for (const flag of ["a", "b"]) await evaluate(flag)
    expect(log).not.toHaveBeenCalled()
    await evaluate("c")
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0][0]).toContain("evaluates flags again")
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("does not log every TTL while one flag keeps failing and another answers", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockImplementation(async (flagKey) => {
      if (flagKey === "a") throw new Error("Flipt answered HTTP 500")
      return answer(true)
    })

    for (let round = 0; round < 3; round++) {
      await evaluate("a").catch(() => {})
      await evaluate("b")
      now += TTL_MS
    }

    expect(warn).toHaveBeenCalledTimes(1)
    expect(log).not.toHaveBeenCalled()
  })

  it("forgets a failing flag that is no longer evaluated, so it hides neither recovery nor the next outage", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockRejectedValue(
      new Error("Flipt answered HTTP 503"),
    )
    await evaluate("a").catch(() => {})
    expect(warn).toHaveBeenCalledTimes(1)

    // Only b is evaluated from now on.
    resolveBooleanEvaluation.mockResolvedValue(answer(true))
    for (let round = 0; round < 5; round++) {
      await evaluate("b")
      now += TTL_MS
    }
    expect(log).toHaveBeenCalledTimes(1)

    resolveBooleanEvaluation.mockRejectedValue(
      new Error("connect ECONNREFUSED"),
    )
    await evaluate("b")
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn.mock.calls[1][0]).toContain("ECONNREFUSED")
  })

  it("starts a new outage when only forgotten failures kept the last one open", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockRejectedValueOnce(
      new Error("Flipt answered HTTP 503"),
    )
    await evaluate("a").catch(() => {})
    now += 14_000
    resolveBooleanEvaluation.mockResolvedValueOnce(answer(true))
    await evaluate("b")
    expect(log).not.toHaveBeenCalled()

    now += 5_000
    resolveBooleanEvaluation.mockRejectedValueOnce(
      new Error("connect ECONNREFUSED"),
    )
    await evaluate("b")

    expect(log).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn.mock.calls[1][0]).toContain("ECONNREFUSED")
  })

  it("does not log every TTL while one context fails and another answers", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockImplementation(async (_key, _default, ctx) => {
      if (ctx.targetingKey === "x") throw new Error("Flipt answered HTTP 500")
      return answer(true)
    })

    for (let round = 0; round < 3; round++) {
      await evaluate("flag", { targetingKey: "x" }).catch(() => {})
      await evaluate("flag", { targetingKey: "y" })
      now += TTL_MS
    }

    expect(warn).toHaveBeenCalledTimes(1)
    expect(log).not.toHaveBeenCalled()
  })

  it("keeps failure markers within the cache bound during an outage", async () => {
    const { provider, evaluate, resolveBooleanEvaluation } = build(2)
    resolveBooleanEvaluation.mockRejectedValue(
      new Error("connect ECONNREFUSED"),
    )

    for (let i = 0; i < 20; i++)
      await evaluate("flag", { targetingKey: `calendar-${i}` }).catch(() => {})

    expect((provider as any).failingEntries.size).toBeLessThanOrEqual(2)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("evicts the least recently refreshed entry past its bound", async () => {
    const { evaluate, resolveBooleanEvaluation } = build(2)
    resolveBooleanEvaluation.mockResolvedValue(answer(true))

    await evaluate("a")
    await evaluate("b")
    await evaluate("c")
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(3)

    await evaluate("c")
    await evaluate("b")
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(3)

    await evaluate("a")
    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(4)
  })

  it("evicts entries with no known answer before one it would serve STALE", async () => {
    const { evaluate, resolveBooleanEvaluation } = build(2)
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockRejectedValue(new Error("connect ECONNREFUSED"))

    await evaluate("a")
    await evaluate("b").catch(() => {})
    await evaluate("c").catch(() => {})
    await evaluate("d").catch(() => {})
    now += TTL_MS

    expect(await evaluate("a")).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
  })

  it("treats an empty error code as a failure, not as the flag's value", async () => {
    const { evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce({
        value: false,
        reason: StandardResolutionReasons.ERROR,
        errorCode: "" as ErrorCode,
      })

    await evaluate()
    now += TTL_MS

    expect(await evaluate()).toEqual(
      answer(true, StandardResolutionReasons.STALE),
    )
  })

  it("keeps a new failure's backoff even when every other entry holds an answer", async () => {
    const { evaluate, resolveBooleanEvaluation } = build(2)
    resolveBooleanEvaluation
      .mockResolvedValueOnce(answer(true))
      .mockResolvedValueOnce(answer(true))
      .mockRejectedValue(new Error("connect ECONNREFUSED"))

    await evaluate("a")
    await evaluate("b")
    await evaluate("c").catch(() => {})
    await evaluate("c").catch(() => {})

    expect(resolveBooleanEvaluation).toHaveBeenCalledTimes(3)
  })

  it("neither logs an outage nor refills the cache for requests aborted by closing", async () => {
    const { provider, evaluate, resolveBooleanEvaluation, onClose } = build()
    let abort!: (error: Error) => void
    resolveBooleanEvaluation.mockReturnValueOnce(
      new Promise((_resolve, reject) => (abort = reject)),
    )
    onClose.mockImplementation(async () => {
      abort(new Error("Provider is closed"))
      return undefined
    })

    const pending = evaluate()
    await provider.onClose()

    await expect(pending).rejects.toThrow("Provider is closed")
    expect(warn).not.toHaveBeenCalled()
    resolveBooleanEvaluation.mockResolvedValueOnce(answer(true))
    expect(await evaluate()).toEqual(answer(true))
  })

  it("serves the last known value to an evaluation cut short by closing", async () => {
    const { provider, evaluate, resolveBooleanEvaluation, onClose } = build()
    resolveBooleanEvaluation.mockResolvedValueOnce(answer(true))
    await evaluate()
    now += TTL_MS
    let abort!: (error: Error) => void
    resolveBooleanEvaluation.mockReturnValueOnce(
      new Promise((_resolve, reject) => (abort = reject)),
    )
    onClose.mockImplementation(async () => {
      abort(new Error("Provider is closed"))
      return undefined
    })

    const pending = evaluate()
    await provider.onClose()

    expect(await pending).toEqual(answer(true, StandardResolutionReasons.STALE))
    expect(warn).not.toHaveBeenCalled()
  })

  it("serves the last known value when a refresh answers an error after closing", async () => {
    const { provider, evaluate, resolveBooleanEvaluation } = build()
    resolveBooleanEvaluation.mockResolvedValueOnce(answer(true))
    await evaluate()
    now += TTL_MS
    let respond!: (details: ResolutionDetails<boolean>) => void
    resolveBooleanEvaluation.mockReturnValueOnce(
      new Promise((resolve) => (respond = resolve)),
    )

    const pending = evaluate()
    await provider.onClose()
    respond({
      value: false,
      reason: StandardResolutionReasons.ERROR,
      errorCode: ErrorCode.GENERAL,
    })

    expect(await pending).toEqual(answer(true, StandardResolutionReasons.STALE))
    expect(warn).not.toHaveBeenCalled()
  })

  it("names itself after the wrapped provider and closes it", async () => {
    const { provider, onClose } = build()

    expect(provider.metadata.name).toBe("Fake remote (cached)")
    await provider.onClose()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
