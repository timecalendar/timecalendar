// The local Expo module lives outside src; this is its only application edge.
// eslint-disable-next-line no-restricted-imports
export {
  type BackgroundStep,
  finishMessage,
  getBackgroundSteps,
  getReceivedAt,
  isInBackground,
  type MessageResult,
  recordBackgroundStep,
  recordsBackgroundSteps,
  startedByMessage,
} from "../../../../modules/background-start"
