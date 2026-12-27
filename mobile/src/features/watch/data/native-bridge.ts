// The local Expo module lives outside src; this is its only application edge.
// eslint-disable-next-line no-restricted-imports
export {
  addWatchSendFailureListener,
  addWatchStateListener,
  addWatchStepsListener,
  getWatchState,
  getWatchSteps,
  sendToWatch,
  type WatchSendResult,
  type WatchState,
} from "../../../../modules/watch-link"
