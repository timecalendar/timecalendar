import { useState } from "react"
import { useMessageHeight } from "../Toaster/messageHeight"

/**
 * The height of the highest message seen since the sheet opened. On a phone,
 * messages are over the top of a sheet, where its close button is. The room
 * stays when the message goes: nothing moves again under a finger.
 */
export const useMessageRoom = (isOpen: boolean) => {
  const height = useMessageHeight()
  const [wasOpen, setWasOpen] = useState(isOpen)
  const [room, setRoom] = useState(0)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    // Not on the way out: the sheet that leaves keeps its height.
    if (isOpen) setRoom(height)
  } else if (isOpen && height > room) setRoom(height)
  return room
}
