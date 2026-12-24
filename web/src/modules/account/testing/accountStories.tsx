import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { StandInScene } from "@timecalendar/client-core/sync/testing"
import { useState, type ReactNode } from "react"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { Toaster } from "@timecalendar/design/components"
import { i18n } from "@/lib/i18n"
import type { AccountSession } from "../data/accountSource"
import { AccountPlaces } from "./AccountPlaces"
import { type FakeAccount, type FakePage, makeAccount } from "./fakeAccount"

// What every story of the account shares: a scene of the stand-in client, and
// the buttons to press, with the keyboard, to reach the screen it shows.

export type AccountStoryProps = {
  scene: Partial<StandInScene>
  session: Partial<AccountSession>
  page?: FakePage
  /** The buttons to press, as keys of the texts. */
  path: readonly string[]
  children?: ReactNode
}

let shown: FakeAccount | null = null
/** The account of the story on screen, to change it from `play`. */
export const shownAccount = () => shown!

export function AccountStory({
  scene,
  session,
  page,
  children,
}: AccountStoryProps) {
  const [account] = useState(() => (shown = makeAccount(scene, session, page)))
  const [queries] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queries}>
      <AccountPlaces account={account}>{children}</AccountPlaces>
      <Toaster />
    </QueryClientProvider>
  )
}

const ACTIONS = ["button", "link", "menuitem", "checkbox"] as const

/** The dialog on top, else the page. */
const front = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1) ??
  document.body

type StoryGlobals = { language?: string }

/** Goes to a button with Tab, then presses Enter. */
export async function press({ language = "fr" }: StoryGlobals, key: string) {
  const text = i18n.getFixedT(language, "account")
  // The menu item also holds its state, and a date may complete a name.
  const name = (found: string) =>
    found.startsWith(text(key as "title", { date: "" }).trimEnd())
  const find = () =>
    ACTIONS.flatMap((role) => within(front()).queryAllByRole(role, { name }))[0]
  await waitFor(() => expect(find()).toBeEnabled(), { timeout: 5000 })
  for (let presses = 0; presses < 40; presses++) {
    if (document.activeElement === find()) break
    await userEvent.tab()
  }
  await expect(find()).toHaveFocus()
  await userEvent.keyboard("{Enter}")
}

/** Colours are checked once the dialogs have finished to appear. */
async function settle() {
  const running = document
    .getAnimations()
    .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity)
  if (running.length === 0) return
  await Promise.allSettled(running.map(({ finished }) => finished))
  await settle()
}

/** Nothing is wider than the screen, dialogs included. */
export async function checkLayout() {
  await settle()
  for (const box of [
    document.documentElement,
    ...document.querySelectorAll('[role="dialog"], .MuiDialogContent-root'),
  ])
    await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth)
}

export async function playPath({
  args,
  globals,
}: {
  args: AccountStoryProps
  globals: StoryGlobals
}) {
  for (const key of args.path) await press(globals, key)
  await checkLayout()
}

export const storyDefaults = {
  component: AccountStory,
  args: { scene: {}, session: {}, path: ["title"] },
  play: playPath,
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
} as const

type AnyStory = { args?: Partial<AccountStoryProps>; globals?: object }

/** The other language in the other theme, so that a pair covers both. */
export const inEnglishDark = <S extends AnyStory>(story: S): S => ({
  ...story,
  globals: { ...story.globals, language: "en", scheme: "dark" },
})

/** On a phone of 390 pixels: the dialogs are sheets at the bottom. */
export const onPhone = <S extends AnyStory>(story: S): S => ({
  ...story,
  globals: {
    ...story.globals,
    viewport: { value: "phone", isRotated: false },
  },
})
