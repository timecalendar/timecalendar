// Who signed in to this browser. Our server writes it, and the page reads it
// without asking anybody. It gives no right: our server never believes it.

export const PERSON_COOKIE = "__Host-tc_person"

export interface SignedIn {
  person: string
  /** Tells this sign-in from another one, and opens nothing. */
  signIn: string
  /** The student ticked "Stay signed in". */
  isLong: boolean
}

export const isPerson = (text: string) => /^[0-9a-f]{32}$/.test(text)

const FORM = /^([0-9a-f]{32})\.([\w-]{43})\.([01])$/

export const writeSignedIn = ({ person, signIn, isLong }: SignedIn) =>
  `${person}.${signIn}.${isLong ? 1 : 0}`

/** From the text of all the cookies. Anything else than our form is nobody. */
export const findSignedIn = (cookies: string): SignedIn | null => {
  const pair = cookies
    .split(/;\s*/)
    .find((text) => text.startsWith(`${PERSON_COOKIE}=`))
  const [, person, signIn, box] =
    FORM.exec(pair?.slice(PERSON_COOKIE.length + 1) ?? "") ?? []
  return person && signIn ? { person, signIn, isLong: box === "1" } : null
}
