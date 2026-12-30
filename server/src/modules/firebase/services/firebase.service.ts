import { Injectable, Logger } from "@nestjs/common"
import firebaseAdmin from "config/firebase"
import { FirebaseMetricsService } from "modules/firebase/services/firebase-metrics.service"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"

const INVALID_TOKEN_ERROR_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
])
const INVALID_TOKEN_ERROR_MESSAGE = "Requested entity was not found."
const FCM_MULTICAST_MAX_TOKENS = 500

export interface MulticastNotifyResult {
  successTokens: string[]
  invalidTokens: string[]
  failedTokens: Array<{ token: string; error: unknown }>
}

function buildMessagePayload({
  notification,
  data,
  collapseId,
  collapseKey,
  threadId,
  wakesApp = false,
}: NotifyOptions) {
  const priority: "high" | "normal" = notification ? "high" : "normal"
  return {
    notification,
    data,
    android: {
      priority,
      ...(collapseKey ? { collapseKey } : {}),
      ...(collapseId ? { notification: { tag: collapseId } } : {}),
    },
    apns: {
      headers: {
        // Apple refuses 10 for a message that shows nothing.
        "apns-priority": notification ? "10" : "5",
        ...(collapseId ? { "apns-collapse-id": collapseId } : {}),
        ...(wakesApp
          ? { "apns-push-type": notification ? "alert" : "background" }
          : {}),
      },
      payload: {
        aps: {
          ...(threadId ? { threadId } : {}),
          ...(wakesApp ? { contentAvailable: true } : {}),
        },
      },
    },
  }
}

@Injectable()
export class FirebaseService {
  private readonly logger = new Logger(FirebaseService.name)

  constructor(private readonly metrics: FirebaseMetricsService) {}

  async notify(token: string, options: NotifyOptions) {
    const attributes = {
      type: options.data?.action ?? "unknown",
      background: options.wakesApp ?? false,
    }

    try {
      const result = await firebaseAdmin.messaging().send({
        ...buildMessagePayload(options),
        token,
      })

      this.metrics.pushNotificationsCounter.add(1, {
        result: "success",
        ...attributes,
      })

      return result
    } catch (e) {
      if (isInvalidTokenError(e)) {
        this.metrics.pushNotificationsCounter.add(1, {
          result: "invalid_token",
          ...attributes,
        })
        this.logger.warn(
          "FCM token no longer registered; caller should remove it from its subscriber list.",
        )
        return null
      }
      if (isMismatchedCredentialError(e)) {
        this.logger.error(
          "FCM mismatched-credential error: treating as operational failure rather than deleting subscriptions (check Firebase service account configuration).",
        )
      }
      this.metrics.pushNotificationsCounter.add(1, {
        result: "failure",
        ...attributes,
      })
      throw e
    }
  }

  /**
   * Sends the same push payload to up to 500 tokens per FCM HTTP call using
   * `sendEachForMulticast`, applying identical per-token dead-token handling
   * and metrics to `notify()`.
   */
  async sendMulticast(
    tokens: readonly string[],
    options: NotifyOptions,
  ): Promise<MulticastNotifyResult> {
    const successTokens: string[] = []
    const invalidTokens: string[] = []
    const failedTokens: Array<{ token: string; error: unknown }> = []

    if (tokens.length === 0) {
      return { successTokens, invalidTokens, failedTokens }
    }

    const attributes = {
      type: options.data?.action ?? "unknown",
      background: options.wakesApp ?? false,
    }
    const payload = buildMessagePayload(options)

    for (
      let offset = 0;
      offset < tokens.length;
      offset += FCM_MULTICAST_MAX_TOKENS
    ) {
      const chunk = tokens.slice(offset, offset + FCM_MULTICAST_MAX_TOKENS)
      let batchResponse: Awaited<
        ReturnType<
          ReturnType<typeof firebaseAdmin.messaging>["sendEachForMulticast"]
        >
      >
      try {
        batchResponse = await firebaseAdmin.messaging().sendEachForMulticast({
          ...payload,
          tokens: chunk,
        })
      } catch (e) {
        if (isMismatchedCredentialError(e)) {
          this.logger.error(
            "FCM mismatched-credential error: treating as operational failure rather than deleting subscriptions (check Firebase service account configuration).",
          )
        }
        this.metrics.pushNotificationsCounter.add(chunk.length, {
          result: "failure",
          ...attributes,
        })
        throw e
      }

      let chunkSuccess = 0
      let chunkInvalid = 0
      let chunkFailure = 0
      let loggedMismatch = false

      for (let i = 0; i < batchResponse.responses.length; i++) {
        const res = batchResponse.responses[i]
        const token = chunk[i]
        if (res.success) {
          chunkSuccess += 1
          successTokens.push(token)
        } else if (isInvalidTokenError(res.error)) {
          chunkInvalid += 1
          invalidTokens.push(token)
        } else {
          chunkFailure += 1
          if (!loggedMismatch && isMismatchedCredentialError(res.error)) {
            loggedMismatch = true
            this.logger.error(
              "FCM mismatched-credential error: treating as operational failure rather than deleting subscriptions (check Firebase service account configuration).",
            )
          }
          failedTokens.push({ token, error: res.error })
        }
      }

      if (chunkSuccess > 0) {
        this.metrics.pushNotificationsCounter.add(chunkSuccess, {
          result: "success",
          ...attributes,
        })
      }
      if (chunkInvalid > 0) {
        this.metrics.pushNotificationsCounter.add(chunkInvalid, {
          result: "invalid_token",
          ...attributes,
        })
        this.logger.warn(
          `${chunkInvalid} FCM token(s) no longer registered; caller should remove them from its subscriber list.`,
        )
      }
      if (chunkFailure > 0) {
        this.metrics.pushNotificationsCounter.add(chunkFailure, {
          result: "failure",
          ...attributes,
        })
      }
    }

    return { successTokens, invalidTokens, failedTokens }
  }
}

function isInvalidTokenError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false
  const code = (e as { code?: unknown }).code
  const message = (e as { message?: unknown }).message
  return (
    (typeof code === "string" && INVALID_TOKEN_ERROR_CODES.has(code)) ||
    message === INVALID_TOKEN_ERROR_MESSAGE
  )
}

function isMismatchedCredentialError(e: unknown): boolean {
  return (
    Boolean(e) &&
    typeof e === "object" &&
    (e as { code?: unknown }).code === "messaging/mismatched-credential"
  )
}
