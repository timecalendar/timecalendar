// Mock react-native-gesture-handler's native module (including v3
// installUIRuntimeBindings) before Reanimated and component tests load.
import "react-native-gesture-handler/jestSetup"

// ReanimatedSwipeable drives shared-value listeners the Reanimated mock does
// not implement, so it is mocked to an inspectable host: the row, both action
// renderers (called with jest.fn methods) and the swipe callbacks as props, so
// a test fires `swipeableWillOpen` on the row's testID.
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
  const React = jest.requireActual("react")
  const { View } = jest.requireActual("react-native")
  const SwipeDirection = { LEFT: "left", RIGHT: "right" }
  const methods = {
    close: jest.fn(),
    openLeft: jest.fn(),
    openRight: jest.fn(),
    reset: jest.fn(),
  }
  const ReanimatedSwipeable = React.forwardRef(function ReanimatedSwipeable(
    {
      children,
      renderLeftActions,
      renderRightActions,
      ...props
    }: {
      children?: unknown
      renderLeftActions?: (...args: unknown[]) => unknown
      renderRightActions?: (...args: unknown[]) => unknown
    },
    ref: unknown,
  ) {
    React.useImperativeHandle(ref, () => methods)
    const shared = { value: 0, get: () => 0 }
    return React.createElement(
      View,
      props,
      renderLeftActions?.(shared, shared, methods) ?? null,
      children,
      renderRightActions?.(shared, shared, methods) ?? null,
    )
  })
  return {
    __esModule: true,
    default: ReanimatedSwipeable,
    SwipeDirection,
    swipeableMethodsMock: methods,
  }
})
