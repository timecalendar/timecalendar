import { Platform } from "react-native"

/** One plain page on Android and the grouped one of iOS, in every state of the screen. */
export const eventDetailsSurface = () =>
  Platform.OS === "android" ? "plain" : "grouped"
