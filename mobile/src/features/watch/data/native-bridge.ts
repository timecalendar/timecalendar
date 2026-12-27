// The local Expo module lives outside src; this is its only application edge.
// eslint-disable-next-line no-restricted-imports
export {
  addWatchSendFailureListener,
  addWatchStateListener,
  getWatchState,
  sendToWatch,
  type WatchSendResult,
  type WatchState,
} from "../../../../modules/watch-link"
