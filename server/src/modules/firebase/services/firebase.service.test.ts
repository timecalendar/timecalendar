import { FirebaseMetricsService } from "modules/firebase/services/firebase-metrics.service"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import { FirebaseService } from "modules/firebase/services/firebase.service"

jest.mock("config/firebase.ts", () => ({}))

function buildMetrics() {
  const add = jest.fn()
  const metrics = {
    pushNotificationsCounter: { add },
  } as unknown as FirebaseMetricsService
  return { metrics, add }
}

describe("FirebaseService", () => {
  beforeEach(() => {
    jest.resetModules()
  })

  it("should notify the user with FCM and count a success", async () => {
    jest.doMock("config/firebase.ts", () => {
      const send = jest.fn(() => Promise.resolve())

      return {
        messaging: jest.fn(() => ({
          send,
        })),
      }
    })

    const token = "123"
    const options: NotifyOptions = {
      notification: {
        title: "Test notification",
        body: "Hello world",
      },
      data: {
        action: "calendar_changed",
        screen: "home",
      },
    }

    const module = require("modules/firebase/services/firebase.service")
    const send = require("config/firebase").messaging().send
    const { metrics, add } = buildMetrics()
    const mockedService: FirebaseService = new module.FirebaseService(metrics)
    await mockedService.notify(token, options)

    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith({
      notification: {
        title: "Test notification",
        body: "Hello world",
      },
      data: {
        action: "calendar_changed",
        screen: "home",
      },
      android: {
        priority: "high",
      },
      apns: {
        headers: {
          "apns-priority": "10",
        },
        payload: {
          aps: {},
        },
      },
      token: "123",
    })
    expect(add).toHaveBeenCalledWith(1, {
      result: "success",
      type: "calendar_changed",
      background: false,
    })
  })

  it("maps collapseId, collapseKey and threadId onto the android/apns blocks", async () => {
    jest.doMock("config/firebase.ts", () => {
      const send = jest.fn(() => Promise.resolve())

      return {
        messaging: jest.fn(() => ({
          send,
        })),
      }
    })

    const module = require("modules/firebase/services/firebase.service")
    const send = require("config/firebase").messaging().send
    const { metrics } = buildMetrics()
    const mockedService: FirebaseService = new module.FirebaseService(metrics)

    await mockedService.notify("123", {
      notification: { title: "t", body: "b" },
      data: { action: "calendar_digest", count: "2" },
      collapseId: "schedule-digest",
      collapseKey: "schedule-digest",
      threadId: "schedule",
    })

    expect(send).toHaveBeenCalledWith({
      notification: { title: "t", body: "b" },
      data: { action: "calendar_digest", count: "2" },
      android: {
        priority: "high",
        collapseKey: "schedule-digest",
        notification: { tag: "schedule-digest" },
      },
      apns: {
        headers: {
          "apns-priority": "10",
          "apns-collapse-id": "schedule-digest",
        },
        payload: {
          aps: { threadId: "schedule" },
        },
      },
      token: "123",
    })
  })

  it("returns null and counts invalid_token when the token is no longer registered (legacy message match)", async () => {
    jest.doMock("config/firebase.ts", () => {
      const send = jest.fn(() =>
        Promise.reject(new Error("Requested entity was not found.")),
      )

      return {
        messaging: jest.fn(() => ({
          send,
        })),
      }
    })

    const token = "abcdef1234567890"
    const options: NotifyOptions = {
      notification: {
        title: "Test notification",
        body: "Hello world",
      },
    }

    const module = require("modules/firebase/services/firebase.service")
    const { metrics, add } = buildMetrics()
    const mockedService: FirebaseService = new module.FirebaseService(metrics)
    const result = await mockedService.notify(token, options)

    expect(result).toBeNull()
    expect(add).toHaveBeenCalledWith(1, {
      result: "invalid_token",
      type: "unknown",
      background: false,
    })
  })

  it.each([
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
  ])(
    "returns null and counts invalid_token when the FCM error code is %s",
    async (errorCode) => {
      jest.doMock("config/firebase.ts", () => {
        const error = new Error("invalid token") as Error & {
          code: string
        }
        error.code = errorCode
        const send = jest.fn(() => Promise.reject(error))

        return {
          messaging: jest.fn(() => ({
            send,
          })),
        }
      })

      const token = "short"
      const options: NotifyOptions = {
        notification: { title: "x", body: "y" },
      }

      const module = require("modules/firebase/services/firebase.service")
      const { metrics, add } = buildMetrics()
      const mockedService: FirebaseService = new module.FirebaseService(metrics)
      const result = await mockedService.notify(token, options)

      expect(result).toBeNull()
      expect(add).toHaveBeenCalledWith(1, {
        result: "invalid_token",
        type: "unknown",
        background: false,
      })
    },
  )

  it("throws and counts failure on messaging/mismatched-credential so credential misdeploys never delete subscriptions", async () => {
    jest.doMock("config/firebase.ts", () => {
      const error = new Error("sender mismatch") as Error & { code: string }
      error.code = "messaging/mismatched-credential"
      const send = jest.fn(() => Promise.reject(error))

      return {
        messaging: jest.fn(() => ({
          send,
        })),
      }
    })

    const module = require("modules/firebase/services/firebase.service")
    const { metrics, add } = buildMetrics()
    const mockedService: FirebaseService = new module.FirebaseService(metrics)

    await expect(
      mockedService.notify("valid-token", {
        notification: { title: "x", body: "y" },
      }),
    ).rejects.toThrow("sender mismatch")
    expect(add).toHaveBeenCalledWith(1, {
      result: "failure",
      type: "unknown",
      background: false,
    })
  })

  it("throws and counts a failure when FCM returns an unknown error", async () => {
    jest.doMock("config/firebase.ts", () => {
      const send = jest.fn(() => Promise.reject(new Error()))

      return {
        messaging: jest.fn(() => ({
          send,
        })),
      }
    })

    const token = "123"
    const options: NotifyOptions = {
      notification: {
        title: "Test notification",
        body: "Hello world",
      },
    }

    const module = require("modules/firebase/services/firebase.service")
    const { metrics, add } = buildMetrics()
    const mockedService: FirebaseService = new module.FirebaseService(metrics)

    await expect(async () => {
      await mockedService.notify(token, options)
    }).rejects.toThrow()
    expect(add).toHaveBeenCalledWith(1, {
      result: "failure",
      type: "unknown",
      background: false,
    })
  })

  describe("for a phone that refreshes in the background", () => {
    const send = jest.fn()
    let service: FirebaseService
    let add: jest.Mock

    beforeEach(() => {
      send.mockReset().mockResolvedValue("message-id")
      jest.doMock("config/firebase.ts", () => ({
        messaging: () => ({ send }),
      }))
      const built = buildMetrics()
      add = built.add
      const module = require("modules/firebase/services/firebase.service")
      service = new module.FirebaseService(built.metrics)
    })

    const alert: NotifyOptions = {
      notification: { title: "t", body: "b" },
      data: { action: "calendar_digest", count: "2" },
      collapseId: "schedule-digest",
      collapseKey: "schedule-digest",
      threadId: "schedule",
    }

    it("sends any other phone the same bytes as before", async () => {
      await service.notify("123", alert)

      expect(JSON.stringify(send.mock.calls[0][0])).toBe(
        '{"notification":{"title":"t","body":"b"},"data":{"action":"calendar_digest","count":"2"},"android":{"priority":"high","collapseKey":"schedule-digest","notification":{"tag":"schedule-digest"}},"apns":{"headers":{"apns-priority":"10","apns-collapse-id":"schedule-digest"},"payload":{"aps":{"threadId":"schedule"}}},"token":"123"}',
      )
    })

    it("adds only what starts the app to an alert", async () => {
      await service.notify("123", alert)
      await service.notify("123", { ...alert, wakesApp: true })

      const [[before], [after]] = send.mock.calls
      expect(after).toEqual({
        ...before,
        apns: {
          headers: { ...before.apns.headers, "apns-push-type": "alert" },
          payload: { aps: { threadId: "schedule", contentAvailable: true } },
        },
      })
      expect(add).toHaveBeenLastCalledWith(1, {
        result: "success",
        type: "calendar_digest",
        background: true,
      })
    })

    it("sends a message that shows nothing as Apple asks for it", async () => {
      await service.notify("123", {
        data: { action: "calendar_refresh" },
        wakesApp: true,
      })

      expect(JSON.parse(JSON.stringify(send.mock.calls[0][0]))).toEqual({
        data: { action: "calendar_refresh" },
        android: { priority: "normal" },
        apns: {
          headers: { "apns-priority": "5", "apns-push-type": "background" },
          payload: { aps: { contentAvailable: true } },
        },
        token: "123",
      })
    })
  })

  describe("sendMulticast", () => {
    it("sends multicast batches with identical payload and classifies success, invalid, and failed tokens", async () => {
      const notRegistered = Object.assign(new Error("not registered"), {
        code: "messaging/registration-token-not-registered",
      })
      const mismatched = Object.assign(new Error("sender mismatch"), {
        code: "messaging/mismatched-credential",
      })
      const sendEachForMulticast = jest.fn().mockResolvedValue({
        successCount: 1,
        failureCount: 3,
        responses: [
          { success: true, messageId: "msg-1" },
          { success: false, error: notRegistered },
          {
            success: false,
            error: new Error("Requested entity was not found."),
          },
          { success: false, error: mismatched },
        ],
      })

      jest.doMock("config/firebase.ts", () => ({
        messaging: () => ({ sendEachForMulticast }),
      }))

      const module = require("modules/firebase/services/firebase.service")
      const { metrics, add } = buildMetrics()
      const service: FirebaseService = new module.FirebaseService(metrics)

      const result = await service.sendMulticast(
        ["tok-ok", "tok-dead-1", "tok-dead-2", "tok-mismatch"],
        {
          data: { action: "calendar_refresh" },
          wakesApp: true,
        },
      )

      expect(sendEachForMulticast).toHaveBeenCalledTimes(1)
      expect(
        JSON.parse(JSON.stringify(sendEachForMulticast.mock.calls[0][0])),
      ).toEqual({
        data: { action: "calendar_refresh" },
        android: { priority: "normal" },
        apns: {
          headers: { "apns-priority": "5", "apns-push-type": "background" },
          payload: { aps: { contentAvailable: true } },
        },
        tokens: ["tok-ok", "tok-dead-1", "tok-dead-2", "tok-mismatch"],
      })
      expect(result.successTokens).toEqual(["tok-ok"])
      expect(result.invalidTokens).toEqual(["tok-dead-1", "tok-dead-2"])
      expect(result.failedTokens).toEqual([
        { token: "tok-mismatch", error: mismatched },
      ])
      expect(add).toHaveBeenCalledWith(1, {
        result: "success",
        type: "calendar_refresh",
        background: true,
      })
      expect(add).toHaveBeenCalledWith(2, {
        result: "invalid_token",
        type: "calendar_refresh",
        background: true,
      })
      expect(add).toHaveBeenCalledWith(1, {
        result: "failure",
        type: "calendar_refresh",
        background: true,
      })
    })

    it("chunks requests larger than 500 tokens into multiple sendEachForMulticast calls", async () => {
      const sendEachForMulticast = jest.fn(async ({ tokens }) => ({
        successCount: tokens.length,
        failureCount: 0,
        responses: tokens.map((_: string, i: number) => ({
          success: true,
          messageId: `msg-${i}`,
        })),
      }))
      jest.doMock("config/firebase.ts", () => ({
        messaging: () => ({ sendEachForMulticast }),
      }))

      const module = require("modules/firebase/services/firebase.service")
      const { metrics } = buildMetrics()
      const service: FirebaseService = new module.FirebaseService(metrics)

      const tokens = Array.from({ length: 650 }, (_, i) => `tok-${i}`)
      const result = await service.sendMulticast(tokens, {
        data: { action: "calendar_refresh" },
        wakesApp: true,
      })

      expect(sendEachForMulticast).toHaveBeenCalledTimes(2)
      expect(sendEachForMulticast.mock.calls[0][0].tokens).toHaveLength(500)
      expect(sendEachForMulticast.mock.calls[1][0].tokens).toHaveLength(150)
      expect(result.successTokens).toHaveLength(650)
    })
  })
})
