import Constants from "expo-constants"
import {
  type EventSubscription,
  requireOptionalNativeModule,
} from "expo-modules-core"

import { parseBackendEnvironmentCapability } from "@/config/backend-environment"

/** What the iPhone knows of its watch. */
export type WatchState = {
  /** False while iOS has not said yet which watch there is: at the start of the app,
   * and while the student changes watch. */
  isSettled: boolean
  isPaired: boolean
  isAppInstalled: boolean
  isWidgetOnFace: boolean
  isReachable: boolean
  /** The revision of the document that this watch holds. Null when it holds none, or did
   * not say so yet. */
  keptRevision: number | null
}

export type WatchSendStep =
  | "activation"
  | "compression"
  | "context"
  | "message"
  | "face"

/** The code is the domain and the number of the error: it holds no content. */
export type WatchSendFailure = { step: WatchSendStep; code: string }

export type WatchSendResult = {
  /**
   * - `noWatch`: there is no watch with the app, nothing was done.
   * - `tooLarge`: nothing left. Give a shorter document.
   * - `waiting`: the session is not ready. The newest document leaves by itself.
   * - `sent`: at least one way took it. `failures` names the others.
   * - `failed`: no way took it. Without `failures`, the native part gave no answer.
   */
  status: "noWatch" | "tooLarge" | "waiting" | "sent" | "failed"
  /** The size once compressed, 0 when nothing was compressed. */
  bytes: number
  sentBy: WatchSendStep[]
  failures: WatchSendFailure[]
}

type WatchLinkNativeModule = {
  getState(): Promise<WatchState & { faceUpdatesLeft: number }>
  send(document: string, wakesFace: boolean): Promise<WatchSendResult>
  getSteps(): Promise<string | null>
  addListener(
    event: "onStateChange",
    listener: (state: WatchState) => void,
  ): EventSubscription
  addListener(
    event: "onSendFailure",
    listener: (failure: WatchSendFailure) => void,
  ): EventSubscription
  addListener(
    event: "onSteps",
    listener: (event: { steps: string }) => void,
  ): EventSubscription
}

// The module exists on iOS only. Android and Jest get the empty answers below.
const nativeModule = () =>
  requireOptionalNativeModule<WatchLinkNativeModule>("WatchLink")

const NO_SUBSCRIPTION: EventSubscription = { remove: () => {} }

const NO_WATCH = {
  isSettled: true,
  isPaired: false,
  isAppInstalled: false,
  isWidgetOnFace: false,
  isReachable: false,
  keptRevision: null,
  faceUpdatesLeft: 0,
}

const isTestBuild = () =>
  parseBackendEnvironmentCapability(
    Constants.expoConfig?.extra?.backendEnvironmentCapability,
  ) !== "production"

/** `faceUpdatesLeft` is what is left today of the 50 fast updates of the face. */
export async function getWatchState(): Promise<
  WatchState & { faceUpdatesLeft: number }
> {
  try {
    return (await nativeModule()?.getState()) ?? NO_WATCH
  } catch {
    // Nothing was said about the watch, so "no watch" would be wrong.
    return { ...NO_WATCH, isSettled: false }
  }
}

/**
 * Gives one whole document to the watch, by each way that can take it. `wakesFace`
 * spends one of the fast updates of the day. A failure is in the answer, never thrown.
 */
export async function sendToWatch(
  document: string,
  { wakesFace }: { wakesFace: boolean },
): Promise<WatchSendResult> {
  const nothingSent = { bytes: 0, sentBy: [], failures: [] }
  try {
    return (
      (await nativeModule()?.send(document, wakesFace)) ?? {
        status: "noWatch",
        ...nothingSent,
      }
    )
  } catch {
    // The error of the bridge can quote the document, so it stops here.
    return { status: "failed", ...nothingSent }
  }
}

export function addWatchStateListener(
  listener: (state: WatchState) => void,
): EventSubscription {
  return (
    nativeModule()?.addListener("onStateChange", listener) ?? NO_SUBSCRIPTION
  )
}

/** The failures that come after the answer of `sendToWatch`. */
export function addWatchSendFailureListener(
  listener: (failure: WatchSendFailure) => void,
): EventSubscription {
  return (
    nativeModule()?.addListener("onSendFailure", listener) ?? NO_SUBSCRIPTION
  )
}

/** The last steps that the watch recorded. Null outside the test builds. */
export async function getWatchSteps(): Promise<string | null> {
  if (!isTestBuild()) return null
  try {
    return (await nativeModule()?.getSteps()) ?? null
  } catch {
    return null
  }
}

/** Never called outside the test builds. */
export function addWatchStepsListener(
  listener: (steps: string) => void,
): EventSubscription {
  if (!isTestBuild()) return NO_SUBSCRIPTION
  return (
    nativeModule()?.addListener("onSteps", ({ steps }) => listener(steps)) ??
    NO_SUBSCRIPTION
  )
}
