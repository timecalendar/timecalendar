import { accountRoute } from "./account-route"

// T28. The question after a sign-in, and its end. A route and not a part of the
// account screen, because the first launch opens it too.
function JoiningSheetContent() {
  return null
}

export const JoiningSheet = accountRoute(JoiningSheetContent)
