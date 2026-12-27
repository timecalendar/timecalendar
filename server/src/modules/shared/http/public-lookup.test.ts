import dns from "node:dns"
import {
  SLOW_LOOKUP_MS,
  lookupPublicAddress,
} from "modules/shared/http/public-lookup"

const HOUR = 60 * 60 * 1000

type Answer = { addresses?: string[]; code?: string; after?: number }

describe("the addresses of a school", () => {
  let answers: Answer[]
  let name: string
  let names = 0

  beforeEach(() => {
    jest.useFakeTimers()
    name = `school-${++names}.example`
    jest.spyOn(dns, "lookup").mockImplementation(((
      _name: string,
      _options: object,
      callback: (error: Error | null, addresses?: dns.LookupAddress[]) => void,
    ) => {
      const {
        addresses = [],
        code,
        after = 0,
      } = answers.length > 1 ? answers.shift()! : answers[0]
      setTimeout(() => {
        if (code) callback(Object.assign(new Error("private"), { code }))
        else
          callback(
            null,
            addresses.map((address) => ({ address, family: 4 })),
          )
      }, after)
    }) as never)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  /** What a lookup gives, and after how long. The last answer repeats. */
  const find = async (next: Answer | Answer[], hostname = name) => {
    answers = [next].flat()
    jest.mocked(dns.lookup).mockClear()
    const startedAt = Date.now()
    const callback = jest.fn()
    let took: number | undefined
    lookupPublicAddress(hostname, { all: true }, (...result) => {
      took = Date.now() - startedAt
      callback(...result)
    })
    await jest.advanceTimersByTimeAsync(5_000)
    expect(callback).toHaveBeenCalledTimes(1)
    const [error, addresses] = callback.mock.calls[0]
    return {
      took,
      found: error
        ? (error.code ?? error.reason)
        : addresses.map(({ address }: dns.LookupAddress) => address),
    }
  }

  const slow = { addresses: ["1.1.1.1"], after: 2_000 }

  it("waits for a slow name server the first time", async () => {
    expect(await find(slow)).toEqual({ took: 2_000, found: ["1.1.1.1"] })
    expect(dns.lookup).toHaveBeenCalledTimes(3)
  })

  it("asks again when it knows no address", async () => {
    expect(await find([slow, { addresses: ["8.8.8.8"], after: 30 }])).toEqual({
      took: SLOW_LOOKUP_MS + 30,
      found: ["8.8.8.8"],
    })
    expect(dns.lookup).toHaveBeenCalledTimes(2)
  })

  it("asks once when the answer comes in time or is known", async () => {
    await find({ addresses: ["1.1.1.1"], after: 300 })
    expect(dns.lookup).toHaveBeenCalledTimes(1)
    await find(slow)
    expect(dns.lookup).toHaveBeenCalledTimes(1)
  })

  it("does not ask again once the request stopped", async () => {
    answers = [slow]
    const request = new AbortController()
    lookupPublicAddress(name, {}, () => undefined, request.signal)
    await jest.advanceTimersByTimeAsync(SLOW_LOOKUP_MS - 100)
    request.abort()
    await jest.advanceTimersByTimeAsync(5_000)
    expect(dns.lookup).toHaveBeenCalledTimes(1)
  })

  it("waits for the other lookups when one fails for the moment", async () => {
    const failed = { code: "EAI_AGAIN", after: 600 }
    expect(await find([failed, failed, slow])).toEqual({
      took: 2 * SLOW_LOOKUP_MS + 2_000,
      found: ["1.1.1.1"],
    })
    name = `other-${name}`
    expect(await find(failed)).toEqual({
      took: 2 * SLOW_LOOKUP_MS + 600,
      found: "EAI_AGAIN",
    })
  })

  it("gives the known address when the name server is slow", async () => {
    await find({ addresses: ["1.1.1.1"] })
    expect(await find({ addresses: ["8.8.8.8"], after: 2_000 })).toEqual({
      took: SLOW_LOOKUP_MS,
      found: ["1.1.1.1"],
    })
    // The late answer serves the next time.
    expect((await find(slow)).found).toEqual(["8.8.8.8"])
  })

  it("prefers a new address that comes in time", async () => {
    await find({ addresses: ["1.1.1.1"] })
    expect(await find({ addresses: ["8.8.8.8"], after: 300 })).toEqual({
      took: 300,
      found: ["8.8.8.8"],
    })
  })

  it("gives the known address when the name server has a problem", async () => {
    expect((await find({ code: "EAI_AGAIN" })).found).toBe("EAI_AGAIN")
    await find({ addresses: ["1.1.1.1"] })
    for (let i = 0; i < 2; i++)
      expect((await find({ code: "EAI_AGAIN" })).found).toEqual(["1.1.1.1"])
  })

  it.each<[string, Answer, string]>([
    ["no longer exists", { code: "ENOTFOUND" }, "ENOTFOUND"],
    ["has no address left", { addresses: [] }, "ENOTFOUND"],
    ["leads to a private address", { addresses: ["10.0.0.8"] }, "private"],
  ])("forgets a name that %s", async (_, next, reason) => {
    await find({ addresses: ["1.1.1.1"] })
    expect((await find(next)).found).toBe(reason)
    expect((await find(slow)).took).toBe(2_000)
    // The same news, too late for this lookup, counts for the next one.
    expect((await find({ ...next, after: 2_000 })).found).toEqual(["1.1.1.1"])
    expect((await find(slow)).took).toBe(2_000)
  })

  it("forgets an address after a day", async () => {
    await find({ addresses: ["1.1.1.1"] })
    await jest.advanceTimersByTimeAsync(23 * HOUR)
    expect((await find(slow)).took).toBe(SLOW_LOOKUP_MS)
    await jest.advanceTimersByTimeAsync(25 * HOUR)
    expect((await find(slow)).took).toBe(2_000)
  })

  it("keeps a limited number of names, the last ones", async () => {
    await find({ addresses: ["1.1.1.1"] }, "first.example")
    await find({ addresses: ["1.1.1.1"] }, "second.example")
    for (let i = 0; i < 998; i++) {
      answers = [{ addresses: ["1.1.1.1"] }]
      lookupPublicAddress(`other-${i}.example`, {}, () => undefined)
    }
    await jest.advanceTimersByTimeAsync(10)
    await find({ addresses: ["1.1.1.1"] }, "last.example")
    expect((await find(slow, "second.example")).took).toBe(SLOW_LOOKUP_MS)
    expect((await find(slow, "first.example")).took).toBe(2_000)
  })
})
