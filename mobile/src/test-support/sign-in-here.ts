import { setPhoneSession } from "@/features/account/data/leaving/phone-session"

/**
 * Who is signed in on the phone, for a screen that has a client of the tests: another
 * value is another sign-in, null is nobody.
 */
export const setSignInHere = (signIn: string | null): void =>
  setPhoneSession({
    forget: () => Promise.resolve(),
    getSignIn: () => signIn,
    isSaving: () => false,
    whenSaved: () => Promise.resolve(),
  })
