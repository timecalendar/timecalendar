import { BackHandler } from "react-native"

// The ways out of a sheet that no button gives. A test file gives it in place of
// `useNavigation` of expo-router, which it mocks:
//
//     useNavigation: jest.requireActual("@/test-support/sheet-navigation")
//       .mockUseNavigation

type Listener = (event: { data: { closing: boolean } }) => void

let isFocused = true

const listeners = new Map<string, Set<Listener>>()

const navigation = {
  isFocused: () => isFocused,
  addListener: (name: string, listener: Listener) => {
    const ofName = listeners.get(name) ?? new Set()
    listeners.set(name, ofName.add(listener))
    return () => void ofName.delete(listener)
  },
}

export const mockUseNavigation = () => navigation

const emit = (name: string, closing: boolean) => {
  for (const listener of listeners.get(name) ?? [])
    listener({ data: { closing } })
}

/** Another screen opens above the sheet, or closes. */
export function setSheetFocused(focused: boolean): void {
  isFocused = focused
  if (focused) emit("focus", false)
}

/** iOS: the finger pulls the sheet down. It may still let it go. */
export const startSwipe = () => emit("transitionStart", true)
export const letSwipeGo = () => emit("gestureCancel", false)

/** Android: whether the screen keeps the gesture for itself. */
export function pressBack(): boolean {
  const pressed = jest
    .mocked(BackHandler.addEventListener)
    .mock.calls.map(([, listener]) => listener)
  // The last one that mounted is asked first.
  return pressed.at(-1)?.({} as never) === true
}
