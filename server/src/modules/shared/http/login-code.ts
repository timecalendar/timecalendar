/**
 * Codes that open the account of a student: the JSON of a Hyperplanning or
 * Pronote QR code, the one of the Moodle app, one-time passwords and passkeys.
 */
const LOGIN_CODE_MARK =
  /"jeton"\s*:|(?:moodlemobile|otpauth(?:-migration)?):\/\/|fido:\/\d/i

/** Where one can start: the JSON holds other secrets before "jeton". */
const LOGIN_CODE_START =
  /[{"]|(?:moodlemobile|otpauth(?:-migration)?):\/\/|fido:\/\d/i

/** Undoes the encoding of a link and the quotes of a JSON inside another. */
const plain = (text: string) =>
  text
    .replace(/%25/g, "%")
    .replace(/%(0[9ad]|[2-7][\da-f])/gi, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    )
    .replace(/\\[nrt]|\+/g, " ")
    .replace(/\\/g, "")

/**
 * Students scan these codes in place of the link of their calendar. They are
 * never opened, written down or passed on.
 */
export const isLoginCode = (text: string) => LOGIN_CODE_MARK.test(plain(text))

/** What takes the place of a code in a text a person wrote. */
export const LOGIN_CODE = "login code, not kept"

/**
 * Keeps the words before a code only. Nothing tells for sure where a code ends,
 * and an encoded one does not tell where it starts.
 */
export const withoutLoginCodes = (text: string) => {
  if (!isLoginCode(text)) return text
  const before = text.slice(0, Math.max(0, text.search(LOGIN_CODE_START)))
  return `${isLoginCode(before) ? "" : before}[${LOGIN_CODE}]`
}
