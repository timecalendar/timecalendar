import { Logger } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { getRepositoryToken } from "@nestjs/typeorm"
import { CalendarFailure } from "modules/calendar-sync/models/calendar-failure.entity"
import { FeedbackWebhookClient } from "modules/contact/clients/feedback-webhook.client"
import { ContactModule } from "modules/contact/contact.module"
import {
  FEEDBACK_PROVIDER_TOKEN,
  type FeedbackProvider,
} from "modules/contact/providers/feedback-provider"
import {
  FeedbackNotConfiguredError,
  UnconfiguredFeedbackProvider,
} from "modules/contact/providers/unconfigured-feedback-provider"
import { ContactService } from "modules/contact/services/contact.service"

type FeedbackEnv = {
  COTTO_FEEDBACK_WEBHOOK_URL: string
}

jest.mock("config/constants", () => ({
  ...jest.requireActual<object>("config/constants"),
  COTTO_FEEDBACK_WEBHOOK_URL: "",
}))

// The provider factory reads these bindings when the module compiles, so
// assigning them on the mocked module selects the provider per test.
const mockedConstants = jest.requireMock<FeedbackEnv>("config/constants")

const WEBHOOK_URL =
  "https://feedback.example.com/api/hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/secret-webhook-token"

const compileContactModule = (env: Partial<FeedbackEnv>) => {
  Object.assign(mockedConstants, {
    COTTO_FEEDBACK_WEBHOOK_URL: "",
    ...env,
  })
  return Test.createTestingModule({ imports: [ContactModule] })
    .overrideProvider(getRepositoryToken(CalendarFailure))
    .useValue({})
    .compile()
}

describe("ContactModule feedback provider configuration", () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, "fetch")
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("wires the webhook client when COTTO_FEEDBACK_WEBHOOK_URL is set", async () => {
    const module = await compileContactModule({
      COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL,
    })

    const provider = module.get<FeedbackProvider>(FEEDBACK_PROVIDER_TOKEN)
    expect(provider).toBeInstanceOf(FeedbackWebhookClient)
    expect(provider.name).toBe("webhook")
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      "Feedback submissions are delivered to the feedback webhook",
    )
    expect(module.get(ContactService)).toBeInstanceOf(ContactService)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  describe("with an invalid configuration", () => {
    let errorLog: jest.SpiedFunction<Logger["error"]>

    beforeEach(() => {
      errorLog = jest
        .spyOn(Logger.prototype, "error")
        .mockImplementation(() => {})
    })

    const submission = {
      message: "private submitted message",
      email: "private@example.fr",
      name: "Private",
      data: {},
    }

    it("boots, logs the actionable error, and fails every submission when COTTO_FEEDBACK_WEBHOOK_URL is missing", async () => {
      const module = await compileContactModule({})
      const expected =
        "Invalid feedback provider configuration: COTTO_FEEDBACK_WEBHOOK_URL is required. Copy the URL from Board settings → Incoming webhook into timecalendar-env-secret."

      const provider = module.get<FeedbackProvider>(FEEDBACK_PROVIDER_TOKEN)
      expect(provider).toBeInstanceOf(UnconfiguredFeedbackProvider)
      expect(provider.name).toBe("unconfigured")
      expect(errorLog).toHaveBeenCalledWith(
        `${expected} Every feedback submission fails with 503 until this is fixed.`,
      )

      errorLog.mockClear()
      const error = await provider
        .send(submission)
        .catch((caught: unknown) => caught)

      expect(error).toBeInstanceOf(FeedbackNotConfiguredError)
      expect(error).toMatchObject({ stage: "config" })
      expect(errorLog).toHaveBeenCalledWith(
        `Feedback not delivered. ${expected}`,
      )
      expect(JSON.stringify(errorLog.mock.calls)).not.toMatch(
        /private|example\.fr/,
      )
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it("withholds the webhook URL when it is malformed", async () => {
      const module = await compileContactModule({
        COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL.replace("https:", "http:"),
      })

      expect(module.get(FEEDBACK_PROVIDER_TOKEN)).toBeInstanceOf(
        UnconfiguredFeedbackProvider,
      )
      expect(errorLog).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(errorLog.mock.calls)).not.toMatch(
        /secret-webhook-token|feedback\.example\.com/,
      )
    })
  })
})
