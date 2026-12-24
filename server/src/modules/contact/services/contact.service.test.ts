import { Logger, ServiceUnavailableException } from "@nestjs/common"
import { WebhookDeliveryError } from "modules/contact/clients/feedback-webhook.client"
import type {
  FeedbackDeliveryStage,
  FeedbackProviderLabel,
} from "modules/contact/providers/feedback-provider"
import { FeedbackNotConfiguredError } from "modules/contact/providers/unconfigured-feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import type { CalendarFailureRepository } from "modules/calendar-sync/repositories/calendar-failure.repository"
import {
  CONTACT_UNAVAILABLE_MESSAGE,
  ContactService,
  REPORTED_LINK_ERROR,
  REPORTED_LINK_MAX_LENGTH,
  UNREADABLE_LINK,
} from "modules/contact/services/contact.service"

describe("ContactService", () => {
  const send = jest.fn()
  const add = jest.fn()
  const keep = jest.fn()
  const buildService = (name: FeedbackProviderLabel = deliveryFailures[0][0]) =>
    new ContactService(
      { name, send },
      { add } as unknown as ContactMetricsService,
      { create: keep } as unknown as CalendarFailureRepository,
    )

  beforeEach(() => {
    jest.clearAllMocks()
    send.mockResolvedValue(undefined)
    keep.mockResolvedValue({ id: "reference" })
  })

  it("sends fully enriched feedback through the configured provider and increments success exactly once", async () => {
    const provider = deliveryFailures[0][0]
    await buildService(provider).sendMessage({
      message: "Message",
      email: "martin.matin@email.com",
      calendarIds: ["123"],
      schoolId: "456",
      schoolName: "School Name",
      gradeName: "Grade Name",
      deviceInfo: "Device Info",
      calendarUrl: "https://example.fr/calendar.ics",
    })

    expect(send).toHaveBeenCalledWith({
      message: "Message",
      email: "martin.matin@email.com",
      name: "Martin Matin",
      data: {
        schoolId: "456",
        schoolName: "School Name",
        gradeName: "Grade Name",
        deviceInfo: "Device Info",
        calendarSite: "example.fr",
        linkReference: "reference",
        calendarIds: "123",
      },
    })
    expect(add).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledWith({
      provider,
      result: "success",
      stage: "complete",
    })
  })

  it("passes empty derived enrichment to the adapter for total normalization", async () => {
    await buildService().sendMessage({
      message: "Message",
      email: "123@email.com",
      calendarIds: [],
    })

    expect(send).toHaveBeenCalledWith({
      message: "Message",
      email: "123@email.com",
      name: "",
      data: { calendarIds: "" },
    })
  })

  describe("with the link of a failed import", () => {
    const sendLink = (calendarUrl: string) =>
      buildService().sendMessage({ message: "M", email: "a@b.fr", calendarUrl })
    const sentData = () =>
      (send.mock.calls[0] as [{ data: Record<string, string> }])[0].data

    it("keeps the link here and sends only its site and a reference", async () => {
      const link =
        "webcal://jane:pass@planning.example.fr:8443/jane.ics?token=private#top"
      await sendLink(` ${link} `)

      expect(keep).toHaveBeenCalledWith(link, REPORTED_LINK_ERROR)
      expect(sentData()).toEqual({
        calendarSite: "planning.example.fr",
        linkReference: "reference",
      })
      expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|jane|pass/)
    })

    it.each(["private/jane.ics", "https://", "mailto:private@example.fr"])(
      "never sends a link it cannot read: %s",
      async (link) => {
        await sendLink(link)
        expect(sentData().calendarSite).toBe(UNREADABLE_LINK)
        expect(JSON.stringify(send.mock.calls)).not.toMatch(/private/)
      },
    )

    it("neither keeps nor sends a code that opens an account", async () => {
      await sendLink("moodlemobile://https://moodle.example?qrlogin=private")
      expect(keep).not.toHaveBeenCalled()
      expect(sentData()).toEqual({ calendarSite: "login code, not kept" })
    })

    it("takes the code out of the message too", async () => {
      await buildService().sendMessage({
        message: 'My code {"jeton":"private"} fails',
        schoolName: "otpauth://totp/private",
        gradeName: "L3 fido:/123",
        calendarName: "otpauth://totp/private",
        email: "otpauth://totp/a:a@b.fr?secret=private",
      })
      expect(send).toHaveBeenCalledWith({
        message: "My code [login code, not kept]",
        email: "[login code, not kept]",
        name: expect.any(String),
        data: {
          schoolName: "[login code, not kept]",
          gradeName: "L3 [login code, not kept]",
          calendarName: "[login code, not kept]",
        },
      })
    })

    it("cuts a link that is too long", async () => {
      await sendLink(`https://example.fr/${"x".repeat(5_000)}`)
      const [kept] = keep.mock.calls[0] as [string]
      expect(kept).toHaveLength(REPORTED_LINK_MAX_LENGTH)
    })

    it("sends the message anyway when the link cannot be kept, without logging it", async () => {
      const warn = jest
        .spyOn(Logger.prototype, "warn")
        .mockImplementation(() => {})
      keep.mockRejectedValueOnce(new Error("private link"))
      await sendLink("https://example.fr/private.ics")

      expect(sentData()).toEqual({ calendarSite: "example.fr" })
      expect(warn).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/private/)
      warn.mockRestore()
    })

    it("keeps nothing when there is no link", async () => {
      await sendLink("  ")
      expect(keep).not.toHaveBeenCalled()
      expect(sentData()).toEqual({})
    })
  })

  const deliveryFailures: [
    FeedbackProviderLabel,
    FeedbackDeliveryStage,
    Error,
  ][] = [
    ["webhook", "request", new WebhookDeliveryError("request")],
    ["webhook", "response", new WebhookDeliveryError("response", 404)],
    ["unconfigured", "config", new FeedbackNotConfiguredError()],
  ]

  it.each(deliveryFailures)(
    "maps a %s %s rejection to one static 503 and one bounded error metric",
    async (provider, stage, deliveryError) => {
      send.mockRejectedValueOnce(deliveryError)

      const error = await buildService(provider)
        .sendMessage({
          message: "private submitted message",
          email: "private@example.fr",
        })
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(ServiceUnavailableException)
      expect((error as Error).message).toBe(CONTACT_UNAVAILABLE_MESSAGE)
      expect(String(error)).not.toMatch(/private|example\.fr|invalid_data/)
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({ provider, result: "error", stage })
      expect(add).not.toHaveBeenCalledWith(
        expect.objectContaining({ result: "success" }),
      )
    },
  )

  it("does not misclassify an unexpected application error as provider downtime", async () => {
    const unexpected = new Error("unexpected")
    send.mockRejectedValueOnce(unexpected)

    await expect(
      buildService().sendMessage({ message: "Message", email: "a@b.fr" }),
    ).rejects.toBe(unexpected)
    expect(add).not.toHaveBeenCalled()
  })
})
