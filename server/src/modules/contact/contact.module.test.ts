import { Logger } from "@nestjs/common"
import { Test } from "@nestjs/testing"
import { CottoClient } from "modules/contact/clients/cotto.client"
import { CrispClient } from "modules/contact/clients/crisp.client"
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
  FEEDBACK_PROVIDER: string
  COTTO_FEEDBACK_WEBHOOK_URL: string
}

jest.mock("config/constants", () => ({
  ...jest.requireActual<object>("config/constants"),
  FEEDBACK_PROVIDER: "",
  COTTO_FEEDBACK_WEBHOOK_URL: "",
}))

// The provider factory reads these bindings when the module compiles, so
// assigning them on the mocked module selects the provider per test.
const mockedConstants = jest.requireMock<FeedbackEnv>("config/constants")

const WEBHOOK_URL =
  "https://cotto.example.com/api/hooks/boards/0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f/feedback/secret-webhook-token"

const compileContactModule = (env: Partial<FeedbackEnv>) => {
  Object.assign(mockedConstants, {
    FEEDBACK_PROVIDER: "",
    COTTO_FEEDBACK_WEBHOOK_URL: "",
    ...env,
  })
  return Test.createTestingModule({ imports: [ContactModule] }).compile()
}

describe("ContactModule feedback provider selection", () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, "fetch")
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each([
    ["unset", {}],
    ["crisp", { FEEDBACK_PROVIDER: "crisp" }],
  ])(
    "wires Crisp when FEEDBACK_PROVIDER is %s, with no Cotto variable and no Cotto call",
    async (_case, env) => {
      const module = await compileContactModule(env)

      const provider = module.get<FeedbackProvider>(FEEDBACK_PROVIDER_TOKEN)
      expect(provider).toBeInstanceOf(CrispClient)
      expect(provider.name).toBe("crisp")
      expect(module.get(ContactService)).toBeInstanceOf(ContactService)
      expect(fetchSpy).not.toHaveBeenCalled()
    },
  )

  it("keeps Crisp when only the Cotto secret is present", async () => {
    const module = await compileContactModule({
      COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL,
    })

    expect(module.get(FEEDBACK_PROVIDER_TOKEN)).toBeInstanceOf(CrispClient)
  })

  it("wires Cotto when FEEDBACK_PROVIDER=cotto and the webhook URL is set", async () => {
    const module = await compileContactModule({
      FEEDBACK_PROVIDER: "cotto",
      COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL,
    })

    const provider = module.get<FeedbackProvider>(FEEDBACK_PROVIDER_TOKEN)
    expect(provider).toBeInstanceOf(CottoClient)
    expect(provider.name).toBe("cotto")
    expect(Logger.prototype.log).toHaveBeenCalledWith(
      "Feedback submissions are delivered to Cotto",
    )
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

    it("boots, logs the actionable error, and fails every submission when FEEDBACK_PROVIDER=cotto lacks the webhook URL", async () => {
      const module = await compileContactModule({ FEEDBACK_PROVIDER: "cotto" })
      const expected =
        "Invalid feedback provider configuration: FEEDBACK_PROVIDER=cotto requires COTTO_FEEDBACK_WEBHOOK_URL. Copy the URL from the Cotto board's Board settings → Incoming webhook into timecalendar-env-secret, or set FEEDBACK_PROVIDER=crisp."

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

    it("does not fall back to Crisp on an unknown FEEDBACK_PROVIDER", async () => {
      const module = await compileContactModule({
        FEEDBACK_PROVIDER: "intercom",
        COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL,
      })

      expect(module.get(FEEDBACK_PROVIDER_TOKEN)).toBeInstanceOf(
        UnconfiguredFeedbackProvider,
      )
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining(
          'FEEDBACK_PROVIDER must be one of "crisp", "cotto" (got "intercom").',
        ),
      )
    })

    it("withholds the webhook URL when it is malformed", async () => {
      const module = await compileContactModule({
        FEEDBACK_PROVIDER: "cotto",
        COTTO_FEEDBACK_WEBHOOK_URL: WEBHOOK_URL.replace("https:", "http:"),
      })

      expect(module.get(FEEDBACK_PROVIDER_TOKEN)).toBeInstanceOf(
        UnconfiguredFeedbackProvider,
      )
      expect(errorLog).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(errorLog.mock.calls)).not.toMatch(
        /secret-webhook-token|cotto\.example\.com/,
      )
    })
  })
})
