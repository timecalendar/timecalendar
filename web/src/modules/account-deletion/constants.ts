export type DeletionLanguage = "fr" | "en"

export const DELETION_PATHS = {
  fr: "/account-deletion",
  en: "/account-deletion/en",
} as const satisfies Record<DeletionLanguage, string>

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
