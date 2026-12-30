import { useRouter } from "expo-router"
import { useEffect, useRef } from "react"
import { Platform } from "react-native"

import { refreshNewestPage } from "@/features/activity"
import { eventRoute, useSyncCalendars } from "@/features/calendar/data"
import {
  getInitialTap,
  onForegroundMessage,
  onNotificationTap,
  recordUnknownError,
  type RemoteMessage,
} from "@/firebase"
import { markNotificationNavigation } from "@/updates/reload-guard"

// The server's v2 wire contract (frozen). A detail push — one FCM message per
// changed event — carries `data.action = "calendar_changed"` with `data.payload`
// a JSON string of { type, event }; `type ∈ new | edit | cancel` (lowercase
// canonical) and `event` carries the iCal `uid`. A digest push carries
// `data.action = "calendar_digest"` with a display-only `data.count`. ADR 028.
const CALENDAR_CHANGED_ACTION = "calendar_changed"
const CALENDAR_DIGEST_ACTION = "calendar_digest"
const CANCEL = "cancel"

// A tap routes to the affected event (new/edit), or to the calendar (cancel — the
// event is gone server-side, so a detail page would be empty — and digests).
export type TapRoute = { kind: "event"; uid: string } | { kind: "calendar" }

// The decoded `payload` shape we depend on — a minimal local type, NOT the server
// types (the wire `event` dates are ISO strings; the parser only needs `uid`).
interface DecodedPayload {
  type?: string
  event?: { uid?: unknown } | null
}

// The slice of the wire message the parser reads: the `data` map (absent in a
// notification-only message). A minimal structural input so the parser stays pure
// and testable without constructing a full RemoteMessage.
interface TapMessage {
  data?: { action?: string; payload?: string } | null
}

/**
 * Whether this message is a calendar change at all — the relevance test, in one
 * place, used by all three entrypoints (ADR 049 / D4).
 *
 * DELIBERATELY NOT `parseNotificationRoute(message) !== null`. A
 * `calendar_changed` whose `payload` fails to decode parses to `null` but is
 * still a real calendar change: routing correctly declines to navigate, and
 * Activity must still refresh.
 */
function isCalendarChangeMessage(message: TapMessage): boolean {
  const action = message.data?.action
  return action === CALENDAR_CHANGED_ACTION || action === CALENDAR_DIGEST_ACTION
}

/**
 * Decode the server's v2 data message into a tap route, or null for anything we
 * do not handle. Pure (no React / Expo / native) so every branch is
 * unit-testable to the branch gate. A malformed `payload` is recorded via
 * `recordError` (the only non-pure dependency, in the catch) and yields null —
 * never a crash. R-2: an unrecognized action is ignored (forward-compatible;
 * the server grows new actions on its own ship).
 */
export function parseNotificationRoute(message: TapMessage): TapRoute | null {
  const data = message.data
  // A digest tap opens the calendar; `payload`/`count` are not read.
  if (data?.action === CALENDAR_DIGEST_ACTION) {
    return { kind: "calendar" }
  }
  if (data?.action !== CALENDAR_CHANGED_ACTION) {
    return null
  }

  let decoded: DecodedPayload | null
  try {
    decoded = JSON.parse(String(data.payload)) as DecodedPayload | null
  } catch (error) {
    recordUnknownError(error, "notifications/tap-routing")
    return null
  }

  // The payload is untrusted JSON: only a non-blank string is a uid. Anything
  // else (a number, an object, "") must not reach the router. The uid itself is
  // never interpolated raw — eventRoute escapes `/`, `?`, `#`, `%` and `..`, so a
  // hostile uid cannot address another route (G3-C4).
  const uid = decoded?.event?.uid
  if (typeof uid !== "string" || uid.trim() === "") {
    return null
  }

  // cancel → the event no longer exists; route to the calendar. Any other type
  // carrying a uid (new / edit, defensively also unknown ones) → the event.
  return decoded?.type === CANCEL
    ? { kind: "calendar" }
    : { kind: "event", uid }
}

/** The event of a tap, or the read of the one that started the app. */
type TapWay = "event" | "launch"

/**
 * The tap-routing dispatcher (ADR 028 / design Decision 2), mounted once in the
 * root layout beside `useNotificationRegistration`. Wires the three messaging
 * entrypoints to the calendar sync + the router:
 *   - Foreground (`onForegroundMessage`): a `calendar_changed` or
 *     `calendar_digest` message refetches the calendar and does NOT navigate
 *     (Flutter parity — never yank the user).
 *   - Background tap (`onNotificationTap`): refetch, then navigate per the route.
 *   - Killed/cold-start (`getInitialTap`): resolved in a ref-guarded mount effect
 *     so the <Stack> is mounted before navigation (Decision 3); refetch then
 *     navigate. A null initial notification is a safe no-op.
 * A failed sync is silent/last-good (ADR 021).
 *
 * ACTIVITY (ADR 049 / D4). Notification receipt now fans out to TWO independent
 * cross-feature seams: the calendar sync above, and a forced Activity refresh
 * beside it. `void refreshNewestPage({ force: true })` is deliberately never
 * chained onto the sync's promise — architecture decision 7 requires the two
 * independent so the push guarantee survives a sync that fails. Independence
 * costs no extra request: when the sync also succeeds, its own post-storage
 * refresh joins this one in the coordinator's single-flight slot. Forced,
 * because a push IS the signal that something changed, so the five-minute
 * freshness window must not suppress it. Failure is silent here too — an
 * Activity refusal must not change what a notification does.
 */
export function useNotificationTapRouting(): void {
  const { sync } = useSyncCalendars()
  const router = useRouter()
  const coldStartHandled = useRef(false)
  const lastTap = useRef<{ id: string | undefined; way: TapWay }>(undefined)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    // The timetable changed while the app was alive. A running refresh may have
    // read it before the change, so it is not enough: another one follows it.
    const syncAfterChange = () => sync({ freshAfterCurrent: true })

    // On iPhone, Firebase gives a tap from before these screens in both ways.
    function isSecondOfPair({ messageId }: RemoteMessage, way: TapWay) {
      const last = lastTap.current
      const isPair =
        Platform.OS === "ios" &&
        messageId !== undefined &&
        messageId === last?.id &&
        way !== last.way
      lastTap.current = isPair ? undefined : { id: messageId, way }
      return isPair
    }

    // A tap while the app is alive. Any notification refetches; only a change
    // needs more than the running refresh.
    function handleTap(message: RemoteMessage): void {
      if (isSecondOfPair(message, "event")) return
      void (isCalendarChangeMessage(message) ? syncAfterChange() : sync())
      routeTap(message)
    }

    // The tap that launched the app joins the launch refresh, which began after
    // it: the classes that the server had saved already hold its change. It asks
    // in the same way as that refresh, or a second request would follow.
    function handleLaunchTap(message: RemoteMessage): void {
      if (isSecondOfPair(message, "launch")) return
      void sync({ staleWhileRevalidate: true })
      routeTap(message)
    }

    // What every tap does beside the refetch: navigate per the route.
    function routeTap(message: TapMessage): void {
      // Beside the sync, never chained onto it (ADR 049 / D4), and gated on the
      // ACTION rather than on the parse below.
      if (isCalendarChangeMessage(message)) {
        void refreshNewestPage({ force: true })
      }
      const route = parseNotificationRoute(message)
      if (route == null) return
      // Claim this foreground so a queued OTA update does not reload the app
      // out from under the screen the tap opens (@/updates reload guard).
      markNotificationNavigation()
      if (route.kind === "event") {
        router.push(eventRoute({ uid: route.uid }))
      } else {
        router.push("/calendar")
      }
    }

    const unsubscribeForeground = onForegroundMessage((message) => {
      if (!isCalendarChangeMessage(message)) return
      void syncAfterChange()
      void refreshNewestPage({ force: true })
    })

    const unsubscribeTap = onNotificationTap(handleTap)

    if (!coldStartHandled.current) {
      coldStartHandled.current = true
      // A rejected read is a no-op launch, never an unhandled rejection; a
      // read settling after unmount must not navigate.
      void getInitialTap()
        .then((message) => {
          if (message != null && mountedRef.current) handleLaunchTap(message)
        })
        .catch(() => {})
    }

    return () => {
      unsubscribeForeground()
      unsubscribeTap()
    }
  }, [sync, router])
}
