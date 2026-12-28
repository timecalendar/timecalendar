import { fireEvent, render } from "@testing-library/react-native"
import type { SignInIdentity } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { openBrowserAsync } from "expo-web-browser"
import { readFileSync } from "node:fs"
import path from "node:path"

import {
  AccountProvider,
  type AccountSession,
  type SignInResult,
} from "@/features/account/data"
import { identityPart } from "@/features/account/ui/parts/identity"
import { signedOutPart } from "@/features/account/ui/parts/signed-out"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import en from "@/i18n/locales/en.json"
import fr from "@/i18n/locales/fr.json"
import { readTexts } from "@/test-support/read-texts"

jest.mock("expo-web-browser", () => ({
  openBrowserAsync: jest.fn(() => Promise.resolve({ type: "cancel" })),
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))

const session = {
  identity: null,
  signIn: jest.fn(() => Promise.resolve("closed" as const)),
  clearSignInResult: jest.fn(),
} satisfies Partial<AccountSession>

const show = (value: Partial<AccountSession> = {}) =>
  render(
    <AccountProvider
      value={{ client: createStandInClient(), ...session, ...value }}
    >
      <signedOutPart.Component state={STATES.signedOut} />
    </AccountProvider>,
  )

const METHODS = ["google", "apple", "email"] as const
const button = (method: string) => `account-sign-in-${method}`

describe("the texts", () => {
  // Each sentence exists word for word in screens.md, without its line breaks.
  const screens = readFileSync(
    path.join(
      __dirname,
      "../../../../../../docs/projects/cloud-sync/screens.md",
    ),
    "utf8",
  )
    .replace(/\n> ?/g, " ")
    .replace(/\*\*|\[|\]/g, "")
    .replace(/\s+/g, " ")
  // Decided here, screens.md has none: a sentence offline, and a hint read aloud.
  const OWN = ["problem.offline", "row.hint"]
  const keys = Object.keys(en).filter(
    (key) =>
      key.startsWith("account.session.") &&
      !OWN.some((own) => key.endsWith(own)) &&
      !/signedIn|row\./.test(key),
  ) as (keyof typeof en)[]

  it.each(keys)("%s", (key) => {
    expect(screens).toContain(en[key])
    expect(screens).toContain(fr[key].replaceAll("’", "'"))
  })
})

describe("signed out", () => {
  it("starts one sign-in for each button, of one size", async () => {
    const view = await show()
    const heights: number[] = []
    for (const method of METHODS) {
      const node = view.getByTestId(button(method))
      await fireEvent.press(node)
      heights.push((node.props.style as { minHeight: number }).minHeight)
    }
    expect(session.signIn.mock.calls).toEqual([
      ["google"],
      ["apple"],
      ["email"],
    ])
    expect(new Set(heights).size).toBe(1)
  })

  it("waits on the button that was pressed, and holds the others", async () => {
    const view = await show({
      signInStatus: { method: "apple", result: null },
    })
    for (const method of METHODS) {
      expect(view.getByTestId(button(method)).props.accessibilityState).toEqual(
        {
          disabled: true,
          busy: method === "apple",
        },
      )
    }
    const progress = view.getByTestId(`${button("apple")}-progress`, {
      includeHiddenElements: true,
    })
    expect(progress).toBeTruthy()
  })

  it.each([
    ["offline", /No internet connection\. The app works as usual\./],
    ["wrongClock", /Check your device's date and time\./],
    [
      "unavailable",
      /Sign-in is unavailable right now\. TimeCalendar works without an account\./,
    ],
    ["failed", /Try again, or continue without an account\./],
  ] as const)("says what to do after %s", async (result, message) => {
    const view = await show({ signInStatus: { method: null, result } })
    expect(view.getByText(message)).toBeOnTheScreen()
  })

  it.each<SignInResult>(["closed", "signedIn"])(
    "says nothing after %s",
    async (result) => {
      const view = await show({ signInStatus: { method: null, result } })
      expect(view.queryByTestId("account-sign-in-problem")).toBeNull()
    },
  )

  it("forgets the message when the student leaves", async () => {
    const view = await show()
    session.clearSignInResult.mockClear()
    await view.unmount()
    expect(session.clearSignInResult).toHaveBeenCalledTimes(1)
  })

  it("holds the buttons while the data of the old app is on its way", async () => {
    jest.mocked(isLegacyMigrationPending).mockReturnValueOnce(true)
    const view = await show()
    expect(
      view.getByText(
        /Your data from the previous version is still being moved/,
      ),
    ).toBeOnTheScreen()
    session.signIn.mockClear()
    await fireEvent.press(view.getByTestId(button("google")))
    expect(session.signIn).not.toHaveBeenCalled()
  })

  it("opens the privacy policy", async () => {
    const view = await show()
    await fireEvent.press(view.getByTestId("account-privacy"))
    expect(openBrowserAsync).toHaveBeenCalledWith(
      "https://timecalendar.app/privacy-policy/en",
    )
  })
})

describe("signed in", () => {
  const identities: [string, SignInIdentity][] = [
    ["lea.m@example.fr, Signed in with Apple, What is saved", IDENTITIES.apple],
    [
      "Signed in with Apple, Hidden address, What is saved",
      IDENTITIES.appleHidden,
    ],
    [
      "lea.m@example.fr, Signed in with Google, What is saved",
      IDENTITIES.google,
    ],
    ["lea.m@example.fr, Signed in with email, What is saved", IDENTITIES.email],
  ]
  it.each(identities)("says %p", async (text, identity) => {
    const client = createStandInClient()
    const view = await render(
      <AccountProvider value={{ client, ...session, identity }}>
        <identityPart.Component state={STATES.upToDate} />
      </AccountProvider>,
    )
    expect(readTexts(view.container).join(", ")).toBe(text)
  })
})
