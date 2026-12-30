import type { QueryClient } from "@tanstack/react-query"
import { downloadQuery } from "../../data/queries/download"
import { repeatOfferQuery } from "../../data/queries/repeat"

// Kept separate from `useRepeatOffer` so `/app`'s route `beforeLoad` can warm
// the repeat offer check and screens without pulling `calendarStore` into the
// shared root bundle.
export const REPEAT_SCREENS_MODULE = {
  name: "repeat-screens",
  load: () => import("./Repeat/screens"),
}

/**
 * Starts checking the repeat flag and warming the repeat screens in parallel
 * with IndexedDB opening so repeating an event works offline as soon as `/app`
 * finishes loading.
 */
export function preloadRepeatOffer(queryClient: QueryClient) {
  if (typeof window === "undefined") return
  void queryClient
    .fetchQuery(repeatOfferQuery())
    .then((isOffered) => {
      if (isOffered) {
        return queryClient.prefetchQuery(downloadQuery(REPEAT_SCREENS_MODULE))
      }
      return undefined
    })
    .catch(() => undefined)
}
