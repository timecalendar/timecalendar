import { type NativeStackNavigationProp, useNavigation } from "expo-router"
import { useEffect } from "react"
import { BackHandler } from "react-native"

import type { SheetExits } from "@/features/account/data/leaving"

/**
 * Every way out of a sheet that waits for an answer stops its work: this returns
 * [Cancel], and listens to the swipe, the back gesture and the unmount. Once it is too
 * late, none of them leaves. `isTooLate` is asked at that moment: a tap can come before
 * the next step is drawn.
 */
export function useSheetExits({
  exits,
  isTooLate,
  close,
}: {
  exits: SheetExits
  isTooLate: () => boolean
  close: () => void
}): () => void {
  const navigation =
    useNavigation<NativeStackNavigationProp<Record<string, undefined>>>()

  useEffect(() => exits.stop, [exits])

  useEffect(() => {
    const stops = [
      navigation.addListener("transitionStart", ({ data }) =>
        data.closing ? exits.hold() : exits.release(),
      ),
      navigation.addListener("gestureCancel", exits.release),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [navigation, exits])

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        // A notification can open a class above the sheet: the gesture is for it.
        if (!navigation.isFocused()) return false
        if (isTooLate()) return true
        exits.stop()
        return false
      },
    )
    return () => subscription.remove()
  }, [navigation, exits, isTooLate])

  return () => {
    if (isTooLate()) return
    exits.stop()
    close()
  }
}
