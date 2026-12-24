/** What an accepted access token says about the person who sent the request. */
export interface AccountIdentity {
  issuer: string
  subject: string
  /**
   * The session at the login service (`sid`). Null when the token names none.
   * Signing out the other devices spares this one.
   */
  sessionId: string | null
  /** The app that signed in (`azp`): the phones or the website. */
  authorizedParty: string
}
