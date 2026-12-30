import type { NotificationSubscriptionCreate } from "@/api/generated/timeCalendar.schemas"

import {
  createNotificationSyncRuntime,
  type NotificationSyncRuntimeDependencies,
} from "./notification-sync-runtime"

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve()
  }
}

function harness(overrides: Partial<NotificationSyncRuntimeDependencies> = {}) {
  let generation = 0
  let dirty = false
  let registeredTokens: string[] = []
  let pendingNativeDelete = false
  let legacyCleanupDone = true
  const transport = jest.fn<
    Promise<void>,
    [NotificationSubscriptionCreate, AbortSignal]
  >()
  transport.mockResolvedValue(undefined)
  const unsubscribeTransport = jest.fn<
    Promise<void>,
    [string, AbortSignal, number | undefined]
  >()
  unsubscribeTransport.mockResolvedValue(undefined)
  const disableAutoInit = jest.fn<Promise<void>, []>()
  disableAutoInit.mockResolvedValue(undefined)
  const disableMessaging = jest.fn<Promise<void>, []>()
  disableMessaging.mockResolvedValue(undefined)
  const recordError = jest.fn()
  const resetIntent = jest.fn(() => {
    generation = 0
    dirty = false
  })
  const dependencies: NotificationSyncRuntimeDependencies = {
    getPreferences: () => ({
      frequency: "immediately",
      nbDaysAhead: 7,
      isActive: true,
    }),
    getToken: async () => "token-a",
    transport,
    unsubscribeTransport,
    getRegisteredTokens: () => [...registeredTokens],
    addRegisteredToken: (next) => {
      if (!registeredTokens.includes(next)) {
        registeredTokens = [...registeredTokens, next]
      }
    },
    removeRegisteredToken: (target) => {
      registeredTokens = registeredTokens.filter((t) => t !== target)
    },
    clearRegisteredTokens: () => {
      registeredTokens = []
    },
    disableAutoInit,
    disableMessaging,
    isPendingNativeDelete: () => pendingNativeDelete,
    setPendingNativeDelete: (next) => {
      pendingNativeDelete = next
    },
    isLegacyCleanupDone: () => legacyCleanupDone,
    markLegacyCleanupDone: () => {
      legacyCleanupDone = true
    },
    recordError,
    isDirty: () => dirty,
    getGeneration: () => generation,
    markDirty: () => {
      generation += 1
      dirty = true
      return { generation, rolledOver: false }
    },
    acknowledge: (candidate) => {
      if (!dirty || candidate !== generation) return false
      dirty = false
      return true
    },
    resetIntent,
    ...overrides,
  }
  const runtime = createNotificationSyncRuntime(dependencies)
  runtime.updatePermission("authorized")
  const ready = () =>
    runtime.updateCalendars({ calendars: [], ready: true, revision: "1" })
  return {
    runtime,
    ready,
    transport,
    unsubscribeTransport,
    disableAutoInit,
    disableMessaging,
    recordError,
    resetIntent,
    getRegisteredTokens: () => [...registeredTokens],
    getRegisteredToken: () => registeredTokens.at(-1),
    setRegisteredToken: (next: string | undefined) => {
      registeredTokens = next ? [next] : []
    },
    isPendingNativeDelete: () => pendingNativeDelete,
    isLegacyCleanupDone: () => legacyCleanupDone,
    setLegacyCleanupDone: (done: boolean) => {
      legacyCleanupDone = done
    },
    isDirty: () => dirty,
    generation: () => generation,
    setMetadata: (nextGeneration: number, nextDirty: boolean) => {
      generation = nextGeneration
      dirty = nextDirty
    },
  }
}

describe("notification sync runtime", () => {
  afterEach(() => jest.useRealTimers())

  it("publishes immutable shared status and disposes subscribers", async () => {
    const h = harness()
    h.ready()
    const listener = jest.fn()
    h.runtime.subscribe(listener)
    h.runtime.start()
    await flush()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
    expect(listener).toHaveBeenCalled()
    listener.mockClear()
    h.runtime.dispose()
    h.runtime.invalidate()
    await flush()
    expect(listener).not.toHaveBeenCalled()
  })

  it("waits separately for unloaded calendars and a missing token", async () => {
    const unloaded = harness()
    unloaded.runtime.start()
    await flush()
    expect(unloaded.runtime.getSnapshot()).toEqual({
      state: "waiting",
      reason: "calendars",
    })
    expect(unloaded.transport).not.toHaveBeenCalled()

    const noToken = harness({ getToken: async () => null })
    noToken.ready()
    noToken.runtime.start()
    await flush()
    expect(noToken.runtime.getSnapshot()).toEqual({
      state: "waiting",
      reason: "registration",
    })
    expect(noToken.transport).not.toHaveBeenCalled()
  })

  // Regression (G3-M15): "waiting: registration" had no retry, so an APNs token
  // that arrived later was never picked up until the next foreground.
  it("ends the registration of removed data before it makes a new one", async () => {
    const order: string[] = []
    let isLeft = true
    let isOnline = false
    const endRegistration = async () => {
      if (!isOnline) throw new Error("offline")
      order.push("ended")
      isLeft = false
    }
    const { runtime, ready, transport } = harness({
      hasRegistrationToEnd: () => isLeft,
      endRegistration,
    })
    transport.mockImplementation(async () => {
      order.push("registered")
    })
    runtime.start()
    ready()
    await flush()
    expect(transport).not.toHaveBeenCalled()
    expect(runtime.getSnapshot()).toEqual({ state: "error" })

    isOnline = true
    runtime.retry()
    await flush()
    expect(order).toEqual(["ended", "registered"])
    runtime.dispose()
  })

  it("polls for registration on the bounded backoff, then waits for a trigger", async () => {
    const timers: { callback: () => void; delay: number }[] = []
    const getToken = jest
      .fn<Promise<string | null>, []>()
      .mockResolvedValue(null)
    const h = harness({
      getToken,
      setTimer: (callback, delay) => {
        timers.push({ callback, delay })
        return timers.length as unknown as ReturnType<typeof setTimeout>
      },
      clearTimer: () => {},
    })
    h.ready()
    h.runtime.start()
    await flush()
    for (let index = 0; index < 3; index += 1) {
      expect(timers[index]?.delay).toBe([1_000, 5_000, 30_000][index])
      timers[index]!.callback()
      await flush()
    }
    expect(getToken).toHaveBeenCalledTimes(4)
    expect(timers).toHaveLength(3)
    expect(h.runtime.getSnapshot()).toEqual({
      state: "waiting",
      reason: "registration",
    })

    getToken.mockResolvedValue("token-late")
    h.runtime.retry()
    await flush()
    expect(h.transport).toHaveBeenCalledWith(
      expect.objectContaining({ fcmToken: "token-late" }),
      expect.anything(),
    )
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("records a sanitized current token-resolution failure", async () => {
    const h = harness({
      getToken: async () => {
        throw new Error("secret-token calendar-id request-body")
      },
    })
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.runtime.getSnapshot()).toEqual({ state: "error" })
    expect(h.recordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Notification subscription synchronization failed",
      }),
      "notifications/subscription",
    )
    expect(JSON.stringify(h.recordError.mock.calls)).not.toContain(
      "secret-token",
    )
    h.runtime.dispose()
  })

  it("publishes acknowledged when a requested drain finds no dirty work", async () => {
    const h = harness({
      markDirty: () => ({ generation: 0, rolledOver: false }),
    })
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
    expect(h.transport).not.toHaveBeenCalled()
  })

  it("sends loaded-empty calendars as an empty array", async () => {
    const h = harness()
    h.ready()
    h.runtime.updateLocale("en")
    h.runtime.updateTimezone("Asia/Kathmandu")
    h.runtime.start()
    await flush()
    expect(h.transport).toHaveBeenCalledWith(
      expect.objectContaining({
        calendarIds: [],
        locale: "en",
        timezone: "Asia/Kathmandu",
      }),
      expect.any(AbortSignal),
    )
  })

  it("serializes A to B and coalesces changes into the latest snapshot", async () => {
    const first = deferred<void>()
    const h = harness()
    h.transport.mockImplementationOnce(() => first.promise)
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(1)

    h.runtime.updateToken("token-b")
    h.runtime.updateToken("token-c")
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(1)
    first.resolve(undefined)
    await flush()

    expect(h.transport).toHaveBeenCalledTimes(2)
    expect(h.transport.mock.calls[1]?.[0].fcmToken).toBe("token-c")
    expect(h.isDirty()).toBe(false)
  })

  it("rechecks identity after asynchronous token resolution", async () => {
    const token = deferred<string | null>()
    const h = harness({ getToken: () => token.promise })
    h.ready()
    h.runtime.start()
    await flush()
    h.runtime.updateToken("new-token")
    token.resolve("old-token")
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(1)
    expect(h.transport.mock.calls[0]?.[0].fcmToken).toBe("new-token")
  })

  it("makes stale success and failure inert", async () => {
    const first = deferred<void>()
    const h = harness()
    h.transport.mockImplementationOnce(() => first.promise)
    h.ready()
    h.runtime.start()
    await flush()
    h.runtime.updateToken("token-b")
    first.reject(new Error("token-a secret-calendar-id payload"))
    await flush()
    expect(h.recordError).not.toHaveBeenCalled()
    expect(h.transport).toHaveBeenCalledTimes(2)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("does not acknowledge when durable validation rejects the candidate", async () => {
    const h = harness({ acknowledge: () => false })
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.isDirty()).toBe(true)
    expect(h.runtime.getSnapshot()).toEqual({ state: "pending" })
  })

  it("advances epoch and aborts active work on generation rollover", async () => {
    const request = deferred<void>()
    let intentListener:
      | ((version: { generation: number; rolledOver: boolean }) => void)
      | undefined
    const unsubscribe = jest.fn()
    const h = harness({
      subscribeIntent: (listener) => {
        intentListener = listener
        return unsubscribe
      },
    })
    h.transport.mockImplementationOnce(() => request.promise)
    h.ready()
    h.runtime.start()
    await flush()
    const signal = h.transport.mock.calls[0]?.[1]
    h.setMetadata(0, true)
    intentListener?.({ generation: 0, rolledOver: true })
    expect(signal?.aborted).toBe(true)
    request.resolve(undefined)
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(2)
    h.runtime.dispose()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it("uses three active retry delays and then stops with dirty error", async () => {
    jest.useFakeTimers()
    const h = harness()
    h.transport.mockRejectedValue(new Error("network"))
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.runtime.getSnapshot()).toEqual({ state: "error" })

    for (const delay of [1_000, 5_000, 30_000]) {
      await jest.advanceTimersByTimeAsync(delay)
      await flush()
    }
    expect(h.transport).toHaveBeenCalledTimes(4)
    expect(jest.getTimerCount()).toBe(0)
    expect(h.isDirty()).toBe(true)
  })

  it("background cancels retry while foreground and manual retry resume", async () => {
    jest.useFakeTimers()
    const h = harness()
    h.transport.mockRejectedValue(new Error("network"))
    h.ready()
    h.runtime.start()
    await flush()
    expect(jest.getTimerCount()).toBe(1)
    h.runtime.setActive(false)
    expect(jest.getTimerCount()).toBe(0)
    h.runtime.foreground()
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(2)
    h.runtime.retry()
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(3)
  })

  it("preserves an inactive lifecycle snapshot supplied before start", async () => {
    const h = harness()
    h.ready()
    h.runtime.setActive(false)
    h.runtime.start()
    await flush()
    expect(h.transport).not.toHaveBeenCalled()
    expect(h.runtime.getSnapshot()).toEqual({ state: "pending" })

    h.runtime.foreground()
    await flush()
    expect(h.transport).toHaveBeenCalledTimes(1)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("does not schedule a retry when a current request fails in background", async () => {
    jest.useFakeTimers()
    const request = deferred<void>()
    const h = harness()
    h.transport.mockImplementationOnce(() => request.promise)
    h.ready()
    h.runtime.start()
    await flush()
    h.runtime.setActive(false)
    request.reject(new Error("network"))
    await flush()
    expect(h.runtime.getSnapshot()).toEqual({ state: "error" })
    expect(jest.getTimerCount()).toBe(0)
  })

  it("makes duplicate and unchanged lifecycle/input commands inert", async () => {
    const h = harness()
    const listener = jest.fn()
    const unsubscribe = h.runtime.subscribe(listener)
    h.runtime.invalidate()
    h.runtime.updateToken(null)
    h.runtime.updateToken(null)
    h.runtime.updateLocale("fr")
    h.runtime.updateTimezone("Europe/Paris")
    h.runtime.updateCalendars({
      calendars: [],
      ready: false,
      revision: "pending",
    })
    expect(listener).not.toHaveBeenCalled()

    h.ready()
    h.runtime.start()
    h.runtime.start()
    await flush()
    expect(h.transport).not.toHaveBeenCalled()
    unsubscribe()
  })

  it("reset aborts old work and its completion cannot acknowledge target work", async () => {
    const request = deferred<void>()
    const h = harness()
    h.transport.mockImplementationOnce(() => request.promise)
    h.ready()
    h.runtime.start()
    await flush()
    const signal = h.transport.mock.calls[0]?.[1]
    h.runtime.resetForEnvironment()
    expect(signal?.aborted).toBe(true)
    expect(h.resetIntent).toHaveBeenCalledTimes(1)
    h.runtime.updatePermission("authorized")
    h.ready()
    h.runtime.updateToken("target-token")
    h.runtime.start()
    request.reject(new Error("late payload"))
    await flush()
    expect(h.recordError).not.toHaveBeenCalled()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
    expect(h.transport).toHaveBeenCalledTimes(2)
    expect(h.transport.mock.calls[1]?.[0].fcmToken).toBe("target-token")
  })

  it("dispose aborts transport and makes its completion inert", async () => {
    const request = deferred<void>()
    const h = harness()
    h.transport.mockImplementationOnce(() => request.promise)
    h.ready()
    h.runtime.start()
    await flush()
    const signal = h.transport.mock.calls[0]?.[1]
    h.runtime.dispose()
    expect(signal?.aborted).toBe(true)
    request.reject(new Error("late failure"))
    await flush()
    expect(h.recordError).not.toHaveBeenCalled()
    expect(h.isDirty()).toBe(true)
  })

  it("recreated runtime replays durable intent from current canonical inputs", async () => {
    let dirty = true
    let generation = 4
    let days = 7
    const sent: NotificationSubscriptionCreate[] = []
    const create = () =>
      createNotificationSyncRuntime({
        getPreferences: () => ({
          frequency: "daily",
          nbDaysAhead: days,
          isActive: true,
        }),
        getToken: async () => "fresh-token",
        transport: async (snapshot) => {
          sent.push(snapshot)
        },
        recordError: jest.fn(),
        isDirty: () => dirty,
        getGeneration: () => generation,
        markDirty: () => {
          generation += 1
          dirty = true
          return { generation, rolledOver: false }
        },
        acknowledge: (candidate) => {
          if (candidate !== generation) return false
          dirty = false
          return true
        },
        resetIntent: jest.fn(),
      })
    const runtime = create()
    runtime.updatePermission("authorized")
    runtime.updateCalendars({ calendars: [], ready: true, revision: "loaded" })
    days = 12
    runtime.start()
    await flush()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.nbDaysAhead).toBe(12)
    expect(Object.keys(sent[0] ?? {})).toEqual(
      expect.arrayContaining(["frequency", "nbDaysAhead", "isActive"]),
    )
  })

  it.each(["unknown", "not_determined", "denied"] as const)(
    "never calls getToken or PUT when permission is %s and no prior token is stored",
    async (permissionState) => {
      const getToken = jest.fn(async () => "should-never-be-minted")
      const h = harness({ getToken })
      h.runtime.updatePermission(permissionState)
      h.ready()
      h.runtime.start()
      await flush()

      expect(getToken).not.toHaveBeenCalled()
      expect(h.transport).not.toHaveBeenCalled()
      expect(h.unsubscribeTransport).not.toHaveBeenCalled()
      expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
    },
  )

  it("never calls getToken or PUT when isActive is false and no prior token is stored", async () => {
    const getToken = jest.fn(async () => "should-never-be-minted")
    const h = harness({
      getToken,
      getPreferences: () => ({
        frequency: "immediately",
        nbDaysAhead: 7,
        isActive: false,
      }),
    })
    h.ready()
    h.runtime.start()
    await flush()

    expect(getToken).not.toHaveBeenCalled()
    expect(h.transport).not.toHaveBeenCalled()
    expect(h.unsubscribeTransport).not.toHaveBeenCalled()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("unsubscribes and deletes local token when permission is revoked after registration", async () => {
    const getToken = jest.fn(async () => "token-registered")
    const h = harness({ getToken })
    h.ready()
    h.runtime.start()
    await flush()

    expect(h.transport).toHaveBeenCalledTimes(1)
    expect(h.getRegisteredToken()).toBe("token-registered")

    // User revokes OS permission -> unsubscribe old token and disable FCM
    h.runtime.updatePermission("denied")
    await flush()

    expect(h.unsubscribeTransport).toHaveBeenCalledTimes(1)
    expect(h.unsubscribeTransport).toHaveBeenCalledWith(
      "token-registered",
      expect.any(AbortSignal),
      expect.any(Number),
    )
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
    expect(h.getRegisteredToken()).toBeUndefined()
    expect(getToken).toHaveBeenCalledTimes(1)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("unsubscribes and retries offline when the user turns notifications off", async () => {
    let isActive = true
    const h = harness({
      getPreferences: () => ({
        frequency: "immediately",
        nbDaysAhead: 7,
        isActive,
      }),
    })
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.getRegisteredToken()).toBe("token-a")

    // First unsubscribe attempt fails offline
    isActive = false
    h.unsubscribeTransport.mockRejectedValueOnce(new Error("offline"))
    h.runtime.invalidate()
    await flush()

    expect(h.runtime.getSnapshot()).toEqual({ state: "error" })
    expect(h.getRegisteredToken()).toBe("token-a")
    expect(h.disableMessaging).not.toHaveBeenCalled()

    // Retrying once back online completes the unsubscribe and local cleanup
    h.runtime.retry()
    await flush()

    expect(h.unsubscribeTransport).toHaveBeenCalledTimes(2)
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
    expect(h.getRegisteredToken()).toBeUndefined()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("best-effort unsubscribes the previous token when FCM rotates tokens", async () => {
    const h = harness()
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.getRegisteredToken()).toBe("token-a")

    h.runtime.updateToken("token-b")
    await flush()

    expect(h.transport).toHaveBeenLastCalledWith(
      expect.objectContaining({ fcmToken: "token-b" }),
      expect.anything(),
    )
    expect(h.getRegisteredToken()).toBe("token-b")
    expect(h.unsubscribeTransport).toHaveBeenCalledWith(
      "token-a",
      expect.any(AbortSignal),
      expect.any(Number),
    )
    expect(h.getRegisteredTokens()).toEqual(["token-b"])
  })

  it("retains the prior token across a failed rotation PUT so opt-out unsubscribes both tokens", async () => {
    const h = harness()
    h.ready()
    h.runtime.start()
    await flush()
    expect(h.getRegisteredTokens()).toEqual(["token-a"])

    // Rotation PUT fails before replacing token-a on the server
    h.transport.mockRejectedValueOnce(new Error("offline"))
    h.runtime.updateToken("token-b")
    await flush()
    expect(h.getRegisteredTokens()).toEqual(["token-a", "token-b"])

    // User revokes permission -> BOTH token-a and token-b must be unsubscribed
    h.runtime.updatePermission("denied")
    await flush()

    expect(h.unsubscribeTransport).toHaveBeenCalledWith(
      "token-a",
      expect.any(AbortSignal),
      expect.any(Number),
    )
    expect(h.unsubscribeTransport).toHaveBeenCalledWith(
      "token-b",
      expect.any(AbortSignal),
      expect.any(Number),
    )
    expect(h.getRegisteredTokens()).toEqual([])
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
  })

  it("deletes a natively minted token when consent is revoked while getToken() is in flight", async () => {
    const tokenLookup = deferred<string | null>()
    const h = harness({ getToken: () => tokenLookup.promise })
    h.ready()
    h.runtime.start()
    await flush()

    // pendingNativeDelete is already persisted before getToken resolves
    expect(h.isPendingNativeDelete()).toBe(true)

    // User revokes permission while native getToken() is pending
    h.runtime.updatePermission("denied")
    tokenLookup.resolve("minted-mid-revoke")
    await flush()

    expect(h.transport).not.toHaveBeenCalled()
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
    expect(h.isPendingNativeDelete()).toBe(false)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("journals token write-ahead so opting out mid-PUT still unsubscribes on the next drain", async () => {
    let isActive = true
    const inFlightPut = deferred<void>()
    const h = harness({
      getPreferences: () => ({
        frequency: "immediately",
        nbDaysAhead: 7,
        isActive,
      }),
    })
    h.transport.mockImplementationOnce(() => inFlightPut.promise)
    h.ready()
    h.runtime.start()
    await flush()

    // Token is journaled BEFORE the PUT settles
    expect(h.getRegisteredToken()).toBe("token-a")

    // User switches off while the first PUT is still in flight
    isActive = false
    h.runtime.invalidate()
    inFlightPut.resolve(undefined)
    await flush()

    expect(h.unsubscribeTransport).toHaveBeenCalledWith(
      "token-a",
      expect.any(AbortSignal),
      expect.any(Number),
    )
    const putGen = h.transport.mock.calls[0]?.[0].clientGeneration
    const unsubGen = h.unsubscribeTransport.mock.calls[0]?.[2]
    expect(typeof putGen).toBe("number")
    expect(unsubGen).toBeGreaterThan(putGen!)
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
    expect(h.getRegisteredToken()).toBeUndefined()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("retries native deleteToken separately when server unsubscribe succeeded but deleteToken failed", async () => {
    const h = harness()
    h.ready()
    h.runtime.start()
    await flush()

    h.disableMessaging.mockRejectedValueOnce(new Error("native delete failed"))
    h.runtime.updatePermission("denied")
    await flush()

    expect(h.disableAutoInit).toHaveBeenCalled()
    expect(h.unsubscribeTransport).toHaveBeenCalledTimes(1)
    expect(h.getRegisteredToken()).toBeUndefined()
    expect(h.isPendingNativeDelete()).toBe(true)
    expect(h.runtime.getSnapshot()).toEqual({ state: "error" })

    // Retry skips the already-completed server unsubscribe and completes native delete
    h.runtime.retry()
    await flush()

    expect(h.unsubscribeTransport).toHaveBeenCalledTimes(1)
    expect(h.disableMessaging).toHaveBeenCalledTimes(2)
    expect(h.isPendingNativeDelete()).toBe(false)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("runs one-shot legacy token cleanup on upgraded denied devices without calling getToken", async () => {
    const getToken = jest.fn(async () => "never-minted")
    const h = harness({ getToken })
    h.setLegacyCleanupDone(false)
    h.runtime.updatePermission("denied")
    h.ready()
    h.runtime.start()
    await flush()

    expect(getToken).not.toHaveBeenCalled()
    expect(h.transport).not.toHaveBeenCalled()
    expect(h.unsubscribeTransport).not.toHaveBeenCalled()
    expect(h.disableMessaging).toHaveBeenCalledTimes(1)
    expect(h.isLegacyCleanupDone()).toBe(true)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("retries offline legacy-only cleanup silently without publishing an error banner", async () => {
    const getToken = jest.fn(async () => "never-minted")
    const h = harness({ getToken })
    h.setLegacyCleanupDone(false)
    h.disableMessaging.mockRejectedValueOnce(new Error("offline"))
    h.runtime.updatePermission("denied")
    h.ready()
    h.runtime.start()
    await flush()

    expect(h.isLegacyCleanupDone()).toBe(false)
    expect(h.recordError).not.toHaveBeenCalled()
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })

    h.runtime.retry()
    await flush()
    expect(h.disableMessaging).toHaveBeenCalledTimes(2)
    expect(h.isLegacyCleanupDone()).toBe(true)
    expect(h.runtime.getSnapshot()).toEqual({ state: "acknowledged" })
  })

  it("never lets a late unsubscribe response erase a token re-registered by a newer generation", async () => {
    let isActive = true
    const slowUnsubA = deferred<void>()
    const failUnsubB = deferred<void>()
    const h = harness({
      getPreferences: () => ({
        frequency: "immediately",
        nbDaysAhead: 7,
        isActive,
      }),
    })
    h.ready()
    h.runtime.start()
    await flush()

    // Rotate to token-b with a failing PUT so both token-a and token-b are in the journal
    h.transport.mockRejectedValueOnce(new Error("offline"))
    h.runtime.updateToken("token-b")
    await flush()
    expect(h.getRegisteredTokens()).toEqual(["token-a", "token-b"])

    // User opts out: token-b unsubscribe rejects fast while token-a stays in flight
    h.unsubscribeTransport
      .mockImplementationOnce(() => slowUnsubA.promise)
      .mockImplementationOnce(() => failUnsubB.promise)
    isActive = false
    h.runtime.invalidate()
    await flush()

    failUnsubB.reject(new Error("timeout"))
    await flush()

    // User re-enables notifications and re-registers token-a before slowUnsubA settles
    isActive = true
    h.runtime.updateToken("token-a")
    h.runtime.invalidate()
    await flush()

    // Now the stale unsubscribe for token-a finally resolves: it must NOT remove token-a
    slowUnsubA.resolve(undefined)
    await flush()

    expect(h.getRegisteredTokens()).toContain("token-a")
  })
})

it("does not send a token acquired while away in system settings", async () => {
  const pending = deferred<string>()
  const h = harness({ getToken: () => pending.promise })
  h.ready()
  h.runtime.start()
  h.runtime.setActive(false)
  pending.resolve("token")
  await flush()
  expect(h.transport).not.toHaveBeenCalled()
  h.runtime.updatePermission("denied")
  h.runtime.foreground()
  await flush()
  expect(h.transport).not.toHaveBeenCalled()
  expect(h.disableMessaging).toHaveBeenCalled()
})

it("skips redundant PUTs when calendar revisions bump without changing calendar IDs", async () => {
  const h = harness()
  h.runtime.updateCalendars({
    calendars: [{ id: "cal-1" }, { id: "cal-2" }],
    ready: true,
    revision: "100",
  })
  h.runtime.start()
  await flush()
  expect(h.transport).toHaveBeenCalledTimes(1)

  for (let sync = 1; sync <= 5; sync += 1) {
    h.runtime.updateCalendars({
      calendars: [{ id: "cal-2" }, { id: "cal-1" }],
      ready: true,
      revision: String(100 + sync),
    })
    await flush()
  }
  expect(h.transport).toHaveBeenCalledTimes(1)

  h.runtime.updateCalendars({
    calendars: [{ id: "cal-1" }, { id: "cal-2" }, { id: "cal-3" }],
    ready: true,
    revision: "200",
  })
  await flush()
  expect(h.transport).toHaveBeenCalledTimes(2)
})
