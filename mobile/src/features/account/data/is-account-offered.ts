import { isDevVariant } from "@/config/variant"

/**
 * Whether this app may show the account at all. The preview and store apps never
 * do: only a development build. T25 replaces this by the server's answer.
 */
export function isAccountOffered(): boolean {
  return isDevVariant()
}
