import { QueueService } from "@lyrolab/nest-shared/queue"
import { EventForChangeDetection } from "modules/calendar-log/models/change-detection/find-event-changes"
import {
  buildPushDeduplicationId,
  SEND_PUSH_DEDUPLICATION_TTL_MS,
  SEND_PUSH_JOB,
  sendPushJobOptions,
} from "modules/notifier/jobs/send-push.constants"
import { CalendarChangeItem } from "modules/notifier/models/notifier"
import {
  buildFcmCalendarChangedJob,
  FcmNotifier,
} from "modules/notifier/notifiers/fcm-notifier"

describe("FcmNotifier", () => {
  const add = jest.fn()
  const queueService = { add } as unknown as QueueService

  const fcmNotifier = new FcmNotifier(queueService, {
    type: "fcm",
    token: "token-123",
  })

  const event: EventForChangeDetection = {
    uid: "event-1",
    title: "Cours",
    location: null,
    startsAt: new Date("2025-01-01T10:00:00.000Z"),
    endsAt: new Date("2025-01-01T11:00:00.000Z"),
  }

  const basePayload = {
    subscriptionId: "sub-1",
    locale: "fr" as const,
    timezone: "Europe/Paris",
  }

  beforeEach(() => {
    add.mockReset()
  })

  it("enqueues one send_push job for a single change", async () => {
    const changes: CalendarChangeItem[] = [{ type: "new", event }]

    await fcmNotifier.onCalendarChanged({
      ...basePayload,
      calendarIds: ["cal-1"],
      changes,
    })

    expect(add).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledWith(
      SEND_PUSH_JOB,
      {
        subscriptionId: "sub-1",
        token: "token-123",
        calendarIds: ["cal-1"],
        push: expect.objectContaining({
          notification: expect.objectContaining({ title: "Nouveau cours" }),
          data: expect.objectContaining({ action: "calendar_changed" }),
          collapseId: "event-1",
        }),
      },
      sendPushJobOptions,
    )
  })

  it("enqueues one digest job for multiple changes", async () => {
    const changes: CalendarChangeItem[] = [
      { type: "new", event },
      { type: "cancel", event: { ...event, uid: "event-2" } },
    ]

    await fcmNotifier.onCalendarChanged({ ...basePayload, changes })

    expect(add).toHaveBeenCalledTimes(1)
    expect(add.mock.calls[0][1].push.data.action).toBe("calendar_digest")
    expect(add.mock.calls[0][1].push.data.count).toBe("2")
  })

  it("enqueues nothing when the filtered change set is empty", async () => {
    await fcmNotifier.onCalendarChanged({ ...basePayload, changes: [] })

    expect(add).not.toHaveBeenCalled()
  })

  it("reuses precomputedPush without rebuilding when provided", async () => {
    const precomputedPush = {
      notification: { title: "Cached title", body: "Cached body" },
      data: { action: "calendar_changed", payload: "{}" },
      collapseId: "event-1",
      threadId: "schedule",
    }

    await fcmNotifier.onCalendarChanged({
      ...basePayload,
      calendarIds: ["cal-1"],
      changes: [{ type: "new", event }],
      precomputedPush,
    })

    expect(add).toHaveBeenCalledTimes(1)
    expect(add.mock.calls[0][1].push).toBe(precomputedPush)

    add.mockReset()
    await fcmNotifier.onCalendarChanged({
      ...basePayload,
      changes: [{ type: "new", event }],
      precomputedPush: null,
    })
    expect(add).not.toHaveBeenCalled()
  })

  it("derives deterministic BullMQ deduplication options and forwards orderingKey when outboxRowIds are provided", () => {
    const jobA = buildFcmCalendarChangedJob(
      { type: "fcm", token: "token-123" },
      {
        ...basePayload,
        calendarIds: ["cal-1"],
        changes: [{ type: "new", event }],
        outboxRowIds: ["row-2", "row-1"],
        orderingKey: "001767085200000000:001767085140000000",
      },
    )
    const jobB = buildFcmCalendarChangedJob(
      { type: "fcm", token: "token-123" },
      {
        ...basePayload,
        calendarIds: ["cal-1"],
        changes: [{ type: "new", event }],
        outboxRowIds: ["row-1", "row-2"],
        orderingKey: "001767085200000000:001767085140000000",
      },
    )
    const jobOtherSub = buildFcmCalendarChangedJob(
      { type: "fcm", token: "token-456" },
      {
        ...basePayload,
        subscriptionId: "sub-2",
        calendarIds: ["cal-1"],
        changes: [{ type: "new", event }],
        outboxRowIds: ["row-1", "row-2"],
      },
    )

    expect(jobA?.opts).toEqual({
      ...sendPushJobOptions,
      deduplication: {
        id: buildPushDeduplicationId("sub-1", ["row-1", "row-2"]),
        ttl: SEND_PUSH_DEDUPLICATION_TTL_MS,
      },
    })
    expect(jobA?.opts?.deduplication).toEqual(jobB?.opts?.deduplication)
    expect(jobA?.opts?.deduplication?.id).not.toBe(
      jobOtherSub?.opts?.deduplication?.id,
    )
    expect(jobA?.data).toMatchObject({
      orderingKey: "001767085200000000:001767085140000000",
    })
  })
})
