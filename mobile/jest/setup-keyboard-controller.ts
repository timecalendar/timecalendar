// react-native-keyboard-controller is a native TurboModule (no off-device JS):
// its shipped Jest mock renders KeyboardProvider as an inert host element and
// the KeyboardAvoidingView/AwareScrollView/StickyView as plain Views, so the
// keyboard-safe layouts render under Jest and their testIDs/props stay
// assertable. The real avoidance is a device check.
jest.mock("react-native-keyboard-controller", () =>
  jest.requireActual("react-native-keyboard-controller/jest"),
)
