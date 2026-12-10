import { router } from "expo-router"
import { useEffect } from "react"

// Leave the current route for Home without stacking a second tab group. The
// root Stack's initialRouteName anchors (tabs) beneath any deep-linked route, so
// POP_TO lands on that existing entry; REPLACE (what <Redirect> does) would put
// a second (tabs) on top of it. replace is only the fallback for when nothing
// is beneath. Used by production guards on dev-only routes (G3-Mo2).
export function useLeaveToHome(): void {
  useEffect(() => {
    if (router.canDismiss()) router.dismissTo("/")
    else router.replace("/")
  }, [])
}
