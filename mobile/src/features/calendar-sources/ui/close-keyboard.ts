import { KeyboardController } from "react-native-keyboard-controller"

const LONGEST_WAIT_MS = 1000

/**
 * Waits until the keyboard is gone. A screen that opens while it still closes
 * can miss the end of it, and keep an empty space of its height for good.
 */
export async function closeKeyboard(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  // The end is not always told, like when the student left the app meanwhile.
  const longestWait = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, LONGEST_WAIT_MS)
  })
  await Promise.race([KeyboardController.dismiss(), longestWait])
  clearTimeout(timer)
}
