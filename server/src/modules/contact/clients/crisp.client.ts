import { Injectable } from "@nestjs/common"
import { CRISP_IDENTIFIER, CRISP_KEY, CRISP_WEBSITE_ID } from "config/constants"
import Crisp, { type ConversationMessageNew } from "crisp-api"
import { removeUndefinedValues } from "modules/shared/helpers/remove-undefined-values"

type CreateConversationParams = {
  message: string
  email: string
  name: string
  data: Record<string, string>
}

export type CrispDeliveryStage = "create" | "metadata" | "message"

export class CrispDeliveryError extends Error {
  constructor(readonly stage: CrispDeliveryStage) {
    super("Contact delivery failed")
    Object.defineProperty(this, "name", { value: "CrispDeliveryError" })
  }
}

type ConversationMetasParams = Omit<CreateConversationParams, "message">

const nonEmpty = (value: string): string | undefined => {
  const normalized = value.trim()
  return normalized || undefined
}

export const buildContactMetas = ({
  email,
  name,
  data,
}: ConversationMetasParams) => {
  const nickname = nonEmpty(name)
  const normalizedData = removeUndefinedValues(
    Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, nonEmpty(value)]),
    ),
  )

  return {
    email,
    ...(nickname ? { nickname } : {}),
    ...(Object.keys(normalizedData).length > 0 ? { data: normalizedData } : {}),
  }
}

@Injectable()
export class CrispClient {
  client: Crisp
  enabled: boolean

  constructor() {
    this.enabled = Boolean(CRISP_IDENTIFIER) && Boolean(CRISP_KEY)
    this.client = new Crisp()

    if (this.enabled)
      this.client.authenticateTier("plugin", CRISP_IDENTIFIER, CRISP_KEY)
  }

  async createConversation({
    message,
    email,
    name,
    data,
  }: CreateConversationParams) {
    const sessionId = await this.runStage("create", async () => {
      const { session_id } =
        await this.client.website.createNewConversation(CRISP_WEBSITE_ID)
      if (!session_id) throw new Error("Crisp returned no session id")
      return session_id
    })

    const metas = buildContactMetas({ email, name, data })
    await this.runStage<unknown>("metadata", () =>
      this.client.website.updateConversationMetas(
        CRISP_WEBSITE_ID,
        sessionId,
        metas,
      ),
    )

    const crispMessage: ConversationMessageNew = {
      type: "text",
      from: "user",
      origin: "chat",
      content: message,
    }
    await this.runStage<unknown>("message", () =>
      this.client.website.sendMessageInConversation(
        CRISP_WEBSITE_ID,
        sessionId,
        crispMessage,
      ),
    )
  }

  private async runStage<T>(
    stage: CrispDeliveryStage,
    operation: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operation()
    } catch {
      throw new CrispDeliveryError(stage)
    }
  }
}
