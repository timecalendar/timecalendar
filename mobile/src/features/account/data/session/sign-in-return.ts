import { signIn } from "."
import { isRedirectUri } from "./login-settings"

/**
 * Where the router goes when the system opens the app with `path`. The address of the
 * sign-in carries a code: it stops here, and never becomes a route.
 *
 * Any other path is given back at once, not in a promise: each start of the app passes
 * here, and the first screen would wait.
 */
export function redirectSignInReturn({
  path,
  initial,
}: {
  path: string
  initial: boolean
}): string | Promise<string | null> {
  return isRedirectUri(path) ? receiveReturn(path, initial) : path
}

async function receiveReturn(
  url: string,
  initial: boolean,
): Promise<string | null> {
  const visit = await signIn.receive(url)
  // It answers no sign-in of ours: made up by another app, or already used.
  if (!visit) return initial ? "/" : null
  // The account screen shows the rest: the wait, then the result.
  return visit.isAwaited ? null : "/account"
}
