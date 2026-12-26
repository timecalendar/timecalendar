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
    {
      notification,
      data,
      collapseId,
      collapseKey,
      threadId,
      wakesApp = false,
    }: NotifyOptions,
  ) {
    const attributes = {
      type: data?.action ?? "unknown",
      background: wakesApp,
    }

    try {
      const result = await firebaseAdmin.messaging().send({
        notification,
        data,
        android: {
          priority: notification ? "high" : "normal",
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
      if (
        e &&
        typeof e === "object" &&
        (e as { code?: unknown }).code === "messaging/mismatched-credential"
      ) {
        this.logger.error(
          "FCM mismatched-credential error — treating as operational failure rather than deleting subscriptions (check Firebase service account configuration).",
        )
      }
      this.metrics.pushNotificationsCounter.add(1, {
        result: "failure",
        ...attributes,
      })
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
