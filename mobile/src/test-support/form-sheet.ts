import type { StackActionType } from "expo-router/react-navigation"

// The sheet of an event form, for a test file that mocks expo-router:
//
//     useNavigation: jest.requireActual("@/test-support/form-sheet")
//       .mockUseNavigation,

/** The form closed its sheet, with the screens under it for `count`. */
export const closeSheet = jest.fn<void, [count: number]>()

const sheet = {
  getState: () => ({ key: "root" }),
  dispatch: (action: StackActionType) => {
    if (action.type !== "POP" || action.target !== "root")
      throw new Error("The form closes its own sheet, and nothing else")
    closeSheet(action.payload.count)
  },
}

export const mockUseNavigation = () => ({ getParent: () => sheet })
