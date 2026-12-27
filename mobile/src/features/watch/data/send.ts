import { Platform } from "react-native"

import { isBackendRuntimeReady } from "@/config/backend-runtime"
import { isRemovingData } from "@/config/data-removal"
import { recordBackgroundStep } from "@/features/background-refresh/data/native-bridge"

import {
  buildEmptyDocument,
  buildWatchDocument,
  WATCH_DAYS,
} from "./build-document"
import { faceKey, isSameTimetable } from "./compare"
import type { WatchDocumentV1 } from "./document"
import { reportWatchFailure } from "./failures"
import {
  forgetLastSent,
  type LastSent,
  readLastRevision,
  readLastSent,
  saveLastSent,
  takeRevision,
} from "./memory"
import {
  addWatchSendFailureListener,
  addWatchStateListener,
  getWatchState,
  sendToWatch,
  type WatchSendResult,
  type WatchState,
} from "./native-bridge"
import { readLanguageAndZone, readWatchTimetable } from "./read-timetable"

// When the timetable leaves for the watch. There is no timer: a change of the timetable, an
// opening of the app or a message is an occasion, and what failed waits for the next one.

/** The limit of modules/watch-link, on the compressed document. */
const MAX_BYTES = 60 * 1024
/** The watch needs a moment to say what it stored. */
const ANSWER_MS = 60 * 1000

/** What iOS last said of the watch, once it knew. */
let known: WatchState | undefined
let isNewWatch = false
/** When the last document was given, for `ANSWER_MS`. */
let givenAt = 0

const hasApp = ({ isSettled, isAppInstalled }: WatchState): boolean =>
  isSettled && isAppInstalled

/** Remembers the state, and whether the app or the watch is another one than before. */
function learn(state: WatchState): void {
  if (!state.isSettled) return
  if (known && state.isAppInstalled) {
    const hasLost = known.keptRevision !== null && state.keptRevision === null
    if (!known.isAppInstalled || hasLost) isNewWatch = true
  }
  known = state
}

/** The erase of the data and the change of server send the last word themselves. */
const maySend = (): boolean => !isRemovingData() && isBackendRuntimeReady()

function reportResult({ status, failures }: WatchSendResult): void {
  if (status === "tooLarge") reportWatchFailure("too large")
  if (status === "failed" && failures.length === 0)
    reportWatchFailure("no answer")
  for (const { step, code } of failures) reportWatchFailure(`${step} ${code}`)
}

/** Saved before it leaves: a stop of the app in between sends nothing twice. */
async function give(
  { days, document }: LastSent,
  wakesFace: boolean,
): Promise<WatchSendResult> {
  const json = JSON.stringify(document)
  saveLastSent(days, json)
  givenAt = Date.now()
  const result = await sendToWatch(json, { wakesFace })
  // Nothing left, so the next occasion must not find it already sent.
  if (["failed", "noWatch", "tooLarge"].includes(result.status))
    forgetLastSent()
  const { status, bytes, sentBy } = result
  recordBackgroundStep(
    `watch document ${document.revision} ${[status, ...sentBy].join(" ")}, ${bytes} bytes`,
  )
  return result
}

/** Whole last days go, as many as the size says, and one at least. */
const fewerDays = (days: number, bytes: number): number =>
  Math.max(1, Math.min(days - 1, Math.floor((days * MAX_BYTES) / bytes)))

async function sendNew(
  build: (days: number) => WatchDocumentV1,
  wakesFaceWith: (document: WatchDocumentV1) => boolean,
): Promise<void> {
  for (let days = WATCH_DAYS; ;) {
    const document = build(days)
    const result = await give({ days, document }, wakesFaceWith(document))
    if (result.status !== "tooLarge" || days === 1) return reportResult(result)
    if (!maySend()) return
    days = fewerDays(days, result.bytes)
  }
}

async function updateOnce(): Promise<void> {
  if (!maySend()) return
  const state = await getWatchState()
  learn(state)
  // Read and given in one go: nothing can change in between.
  if (!maySend()) return
  const last = readLastSent()
  // iOS will say it soon, and that is an occasion. A phone that already sent has a watch.
  if (state.isSettled ? !state.isAppInstalled : !last) return

  const now = new Date()
  const timetable = readWatchTimetable(now)
  const isNew = isNewWatch
  isNewWatch = false
  const lastRevision = readLastRevision()
  const kept = state.keptRevision
  const isBehind = kept === null || kept < lastRevision
  const isAhead = kept !== null && kept > lastRevision

  const isSame =
    last !== undefined &&
    isSameTimetable(
      last.document,
      buildWatchDocument(timetable, { revision: 0, days: last.days }),
      now,
    )
  if (isSame && !isAhead) {
    // It could not store the last one: the same leaves again, with its revision.
    const isAwaited = Date.now() - givenAt < ANSWER_MS
    if (state.isSettled && isBehind && (isNew || !isAwaited))
      reportResult(await give(last, isNew))
    return
  }

  const hasFaceUpdates = !state.isSettled || state.faceUpdatesLeft > 0
  const lastFace =
    last && !isAhead && !isNew ? faceKey(last.document, now) : undefined
  const revision = takeRevision(kept)
  await sendNew(
    (days) => buildWatchDocument(timetable, { revision, days }),
    (document) => hasFaceUpdates && lastFace !== faceKey(document, now),
  )
}

let running: Promise<void> | undefined
let isAskedAgain = false

async function updateUntilDone(): Promise<void> {
  do {
    isAskedAgain = false
    try {
      await updateOnce()
    } catch {
      // The error can quote what was read, so it stops here.
      reportWatchFailure("read")
    }
  } while (isAskedAgain)
  running = undefined
}

/** One at a time. Whoever asks during one gets another one after it. */
function update(): Promise<void> {
  if (running) isAskedAgain = true
  else running = updateUntilDone()
  return running
}

/** Whether the phone already sent again for a watch that holds a later revision. */
let hasAnswered = false

/**
 * An occasion to send: the watch gets the timetable of the phone if it does not have it. It
 * never rejects. Without a watch that has the app, nothing is read.
 */
export function updateWatch(): Promise<void> {
  // The Android app has no watch.
  if (Platform.OS !== "ios") return Promise.resolve()
  hasAnswered = false
  return update()
}

/** Follows the watch: one that just got the app has nothing yet. Returns how to stop. */
export function followWatch(): () => void {
  if (Platform.OS !== "ios") return () => undefined
  const states = addWatchStateListener((state) => {
    const isFirst = known === undefined
    learn(state)
    if (!hasApp(state)) return
    // One answer between two occasions, so the phone and the watch never go on for ever. A
    // watch that holds an older one waits for the next occasion: its disk can be full.
    const isAhead = (state.keptRevision ?? 0) > readLastRevision()
    if (!isFirst && !isNewWatch && !(isAhead && !hasAnswered)) return
    hasAnswered = true
    void update()
  })
  const failures = addWatchSendFailureListener(({ step, code }) =>
    reportWatchFailure(`${step} ${code}`),
  )
  return () => {
    states.remove()
    failures.remove()
  }
}

/**
 * Takes the classes away from the watch, when the data of the phone is erased or the server
 * changes. It does not wait and never throws. A document that arrives late has a lower
 * revision, so it brings nothing back. The next start says it again: nothing is remembered.
 */
export function clearWatch(): void {
  if (Platform.OS !== "ios" || (known && !known.isAppInstalled)) return
  try {
    const document = buildEmptyDocument({
      ...readLanguageAndZone(),
      now: new Date(),
      revision: takeRevision(known?.keptRevision ?? null),
    })
    void sendToWatch(JSON.stringify(document), { wakesFace: true }).then(
      reportResult,
    )
  } catch {
    reportWatchFailure("erase")
  }
}

/** Test-only: the memory of a start of the app. */
export function resetWatchForTests(): void {
  known = undefined
  isNewWatch = false
  givenAt = 0
  running = undefined
  isAskedAgain = false
  hasAnswered = false
}
