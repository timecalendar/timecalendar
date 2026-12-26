import {
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  scheduleNotificationAsync,
  setNotificationHandler,
} from "expo-notifications"

import {
  cancelClassReminder,
  installClassReminderPresentation,
  listScheduledClassReminderIds,
  parseClassReminderPayload,
  scheduleClassReminder,
} from "./native"

jest.mock("expo-notifications", () => ({
  addNotificationResponseReceivedListener: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  getAllScheduledNotificationsAsync: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: "date" },
  scheduleNotificationAsync: jest.fn(() => Promise.resolve("id")),
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

describe("class-reminder native adapter", () => {
  it("lists only the tc-class-reminder namespace (never FCM or others)", async () => {
    jest
      .mocked(getAllScheduledNotificationsAsync)
      .mockResolvedValue([
        { identifier: "tc-class-reminder:a" },
        { identifier: "fcm-123" },
        { identifier: "other-feature:b" },
      ] as never)
    await expect(listScheduledClassReminderIds()).resolves.toEqual([
      "tc-class-reminder:a",
    ])
  })

  it("refuses to cancel an id outside the namespace", async () => {
    await cancelClassReminder("fcm-123")
    expect(cancelScheduledNotificationAsync).not.toHaveBeenCalled()
    await cancelClassReminder("tc-class-reminder:a")
    expect(cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      "tc-class-reminder:a",
    )
  })

  it("schedules a date trigger on the class_reminders channel", async () => {
    const fireAt = new Date("2026-12-14T07:30:00Z")
    await scheduleClassReminder({
      id: "tc-class-reminder:x",
      kind: "first-class",
      fireAt,
      title: "In 30 min: TP",
      body: "Salle 1",
      target: { kind: "event", uid: "tp" },
    })
    expect(scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: "tc-class-reminder:x",
      content: {
        title: "In 30 min: TP",
        body: "Salle 1",
        data: {
          source: "tc-class-reminder",
          target: { kind: "event", uid: "tp" },
        },
        sound: "default",
      },
      trigger: { type: "date", date: fireAt, channelId: "class_reminders" },
    })
  })

  it("presents only our reminders in the foreground", async () => {
    installClassReminderPresentation()
    const handler = jest.mocked(setNotificationHandler).mock.calls[0]![0]!
    const ours = await handler.handleNotification({
      request: { identifier: "tc-class-reminder:a" },
    } as never)
    const fcm = await handler.handleNotification({
      request: { identifier: "0:1234%abcd" },
    } as never)
    expect(ours).toMatchObject({ shouldShowBanner: true, shouldShowList: true })
    expect(fcm).toMatchObject({
      shouldShowBanner: false,
      shouldShowList: false,
    })
  })

  describe("parseClassReminderPayload", () => {
    const data = (target: unknown) => ({ source: "tc-class-reminder", target })

    it("decodes an event and the home target", () => {
      expect(
        parseClassReminderPayload(
          "tc-class-reminder:a",
          data({ kind: "event", uid: "ev/1" }),
        ),
      ).toEqual({ kind: "event", uid: "ev/1" })
      expect(
        parseClassReminderPayload(
          "tc-class-reminder:b",
          data({ kind: "home" }),
        ),
      ).toEqual({ kind: "home" })
    })

    it("reads the day of a date, and nothing that is not one", () => {
      const read = (day: unknown) =>
        parseClassReminderPayload(
          "tc-class-reminder:a",
          data({ kind: "event", uid: "basket", day }),
        )
      expect(read("2026-10-29")).toEqual({
        kind: "event",
        uid: "basket",
        day: "2026-10-29",
      })
      expect(read(4)).toEqual({ kind: "event", uid: "basket" })
    })

    it.each([
      ["fcm-1", data({ kind: "home" })],
      ["tc-class-reminder:a", { source: "other", target: { kind: "home" } }],
      ["tc-class-reminder:a", data({ kind: "event", uid: " " })],
      ["tc-class-reminder:a", data({ kind: "event", uid: 4 })],
      ["tc-class-reminder:a", null],
      ["tc-class-reminder:a", data(null)],
    ])("ignores %j / %j", (identifier, payload) => {
      expect(parseClassReminderPayload(identifier, payload)).toBeNull()
    })
  })
})
