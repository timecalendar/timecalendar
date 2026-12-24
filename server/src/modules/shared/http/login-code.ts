/**
 * Codes that open the account of a student: the JSON of a Hyperplanning or
 * Pronote QR code, the one of the Moodle app, one-time passwords and passkeys.
 */
const LOGIN_CODES = [
  /(?:\{[^{}]*)?"jeton"\s*:[^{}]*\}?/gi,
  /\b(?:moodlemobile|otpauth(?:-migration)?):\/\/\S*/gi,
  /\bfido:\/\d+/gi,
]

/** Undoes the encoding of a link and the quotes of a JSON inside another. */
const plain = (text: string) =>
  text
    .replace(/%25/g, "%")
    .replace(/%([2-7][\da-f])/gi, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    )
    .replace(/\\/g, "")

/**
 * Students scan these codes in place of the link of their calendar. They are
 * never opened, written down or passed on.
 */
export const isLoginCode = (text: string) =>
  LOGIN_CODES.some((code) => plain(text).search(code) >= 0)

/** What takes the place of a code in a text a person wrote. */
export const LOGIN_CODE = "login code, not kept"

export const withoutLoginCodes = (text: string) => {
  if (!isLoginCode(text)) return text
  const clean = LOGIN_CODES.reduce(
    (rest, code) => rest.replace(code, `[${LOGIN_CODE}]`),
    text,
  )
  // An encoded code cannot be cut out of its text: keep nothing.
  return isLoginCode(clean) ? `[${LOGIN_CODE}]` : clean
}
