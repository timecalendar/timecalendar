import { ServiceUnavailableException } from "@nestjs/common"
import { CottoDeliveryError } from "modules/contact/clients/cotto.client"
import type {
  FeedbackDeliveryStage,
  FeedbackProviderLabel,
} from "modules/contact/providers/feedback-provider"
import { FeedbackNotConfiguredError } from "modules/contact/providers/unconfigured-feedback-provider"
import { ContactMetricsService } from "modules/contact/services/contact-metrics.service"
import {
  CONTACT_UNAVAILABLE_MESSAGE,
  ContactService,
} from "modules/contact/services/contact.service"

describe("ContactService", () => {
  const send = jest.fn()
  const add = jest.fn()
  const buildService = (name: FeedbackProviderLabel = deliveryFailures[0][0]) =>
    new ContactService({ name, send }, {
      add,
    } as unknown as ContactMetricsService)

  beforeEach(() => {
    jest.clearAllMocks()
    send.mockResolvedValue(undefined)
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
        calendarUrl: "https://example.fr/calendar.ics",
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

  const deliveryFailures: [
    FeedbackProviderLabel,
    FeedbackDeliveryStage,
    Error,
  ][] = [
    ["cotto", "request", new CottoDeliveryError("request")],
    ["cotto", "response", new CottoDeliveryError("response", 404)],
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
