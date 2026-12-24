/**
 * Codes that open the account of a student: the JSON of a Hyperplanning or
 * Pronote QR code, the one of the Moodle app, one-time passwords and passkeys.
 */
const LOGIN_CODE =
  /(?:"|%22)jeton(?:"|%22)\s*(?::|%3a)|moodlemobile:|otpauth(?:-migration)?:|^\s*fido:/i

/**
 * Students scan these codes in place of the link of their calendar. They are
 * never opened, written down or passed on.
 */
export const isLoginCode = (text: string) => LOGIN_CODE.test(text)
