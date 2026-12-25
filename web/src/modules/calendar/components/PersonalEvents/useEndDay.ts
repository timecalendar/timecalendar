import { useState } from "react"

/**
 * Whether the form shows the date of the end. It does once the event ends another
 * day, or once the student asks for it. `isSameDay` is undefined while a date is
 * incomplete: the form then keeps what it shows.
 */
export function useEndDay(isSameDay: boolean | undefined) {
  const [isAsked, setAsked] = useState(false)
  const [isOtherDay, setOtherDay] = useState(isSameDay === false)
  if (isSameDay !== undefined && isOtherDay === isSameDay)
    setOtherDay(!isSameDay)
  return {
    isShown: isAsked || isOtherDay,
    open: () => setAsked(true),
    close: () => {
      setAsked(false)
      setOtherDay(false)
    },
  }
}
