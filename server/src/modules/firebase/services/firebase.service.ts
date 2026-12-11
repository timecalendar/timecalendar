import { Injectable, Logger } from "@nestjs/common"
import firebaseAdmin from "config/firebase"
import { FirebaseMetricsService } from "modules/firebase/services/firebase-metrics.service"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"

const INVALID_TOKEN_ERROR_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
])
const INVALID_TOKEN_ERROR_MESSAGE = "Requested entity was not found."

@Injectable()
export class FirebaseService {
  private readonly logger = new Logger(FirebaseService.name)

  constructor(private readonly metrics: FirebaseMetricsService) {}

  async notify(
    token: string,
    { notification, data, collapseId, collapseKey, threadId }: NotifyOptions,
  ) {
    const type = data?.action ?? "unknown"

    try {
      const result = await firebaseAdmin.messaging().send({
        notification,
        data,
        android: {
          priority: "high",
          ...(collapseKey ? { collapseKey } : {}),
          ...(collapseId ? { notification: { tag: collapseId } } : {}),
        },
        apns: {
          headers: {
            "apns-priority": "10",
            ...(collapseId ? { "apns-collapse-id": collapseId } : {}),
          },
          payload: {
            aps: threadId ? { threadId } : {},
          },
        },
        token,
      })

      this.metrics.pushNotificationsCounter.add(1, { result: "success", type })

      return result
    } catch (e) {
      if (isInvalidTokenError(e)) {
        this.metrics.pushNotificationsCounter.add(1, {
          result: "invalid_token",
          type,
        })
        this.logger.warn(
          "FCM token no longer registered; caller should remove it from its subscriber list.",
        )
        return null
      }
      if (
        e &&
        typeof e === "object" &&
        (e as { code?: unknown }).code === "messaging/mismatched-credential"
      ) {
        this.logger.error(
          "FCM mismatched-credential error — treating as operational failure rather than deleting subscriptions (check Firebase service account configuration).",
        )
      }
      this.metrics.pushNotificationsCounter.add(1, { result: "failure", type })
      throw e
    }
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
