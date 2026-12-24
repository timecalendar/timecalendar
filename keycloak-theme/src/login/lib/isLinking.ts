import type { KcContext } from "../KcContext"

/** Is the student adding Google or Apple to an account that exists? */
export const isLinking = ({ loginAction }: KcContext["url"]) =>
  loginAction.includes("/first-broker-login")
