export type DeletionLanguage = "fr" | "en"

export const DELETION_PATHS = {
  fr: "/account-deletion",
  en: "/account-deletion/en",
} as const satisfies Record<DeletionLanguage, string>

/** Apple made it for a student who hides their own address. */
export const isHiddenAddress = (address: string) =>
  address.toLowerCase().endsWith("@privaterelay.appleid.com")

/**
 * The address of a sign-in that returns to this page. A link and not a form:
 * the content policy stops a form that ends at the login server.
 */
export const signInAddress = (
  lang: DeletionLanguage,
  /** The session whose student confirms with Apple. */
  session?: string,
) =>
  `/auth/sign-in?${new URLSearchParams({
    to: DELETION_PATHS[lang],
    lang,
    ...(session !== undefined && { with: "apple", session }),
  })}`
