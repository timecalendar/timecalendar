import { readFileSync } from "node:fs"
import { join } from "node:path"
import { configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { STATES } from "@timecalendar/client-core/sync/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { NAMESPACES, SUPPORTED_LANGUAGES } from "@/locales"
import { allResources as resources } from "@/test/allLocales"
import { CalendarWorkspacePage } from "@/modules/calendar/pages/CalendarWorkspacePage"
import {
  useWorkspaceStore,
  workspaceActions,
} from "@/modules/calendar/store/calendarStore"
import { answerNothingOffered } from "@/modules/calendar/testing/clientConfiguration"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "@/modules/calendar/testing/workspace"
import { renderWithProvidersAsync } from "@/test/render"
import * as accountSource from "./data/accountSource"
import { makeAccount, makeQuestion } from "./testing/fakeAccount"

// The places of the website that may mention the account, and no others. With
// the switch off, nobody sees them and their code is not even downloaded.

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)
const screens = vi.hoisted(() => ({ loads: 0 }))
const asked = vi.hoisted(() => vi.fn())
vi.mock("./data/accountOffer", () => ({ readOffer: asked }))
vi.mock("./screens", async (original) => {
  screens.loads += 1
  return original()
})

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const sources = import.meta.glob<string>("/src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
})
const SHIPPED = Object.entries(sources).filter(
  ([path]) =>
    !/\.(test|stories)\.tsx?$/.test(path) &&
    !path.includes("/testing/") &&
    !path.startsWith("/src/test/"),
)
const shippedWith = (text: RegExp) =>
  SHIPPED.flatMap(([path, source]) => (text.test(source) ? [path] : []))

/** screens.md, "Where the account appears", for the website. */
const PLACES: Readonly<Record<string, string>> = {
  "/src/modules/calendar/pages/CalendarWorkspacePage.tsx":
    "opens the account, and holds its sheet",
  "/src/modules/calendar/components/CalendarToolbar/ToolbarMoreMenu.tsx":
    "the menu, above the theme",
  "/src/modules/calendar/components/StorageStatus.tsx":
    "the storage line of the sidebar",
  "/src/modules/calendar/components/WelcomeEmptyState/WelcomeEmptyStateUI.tsx":
    "the link of the empty calendar",
  "/src/modules/calendar/components/CalendarWorkspace/OpenedWorkspace.tsx":
    "the line at the next opening",
  "/src/modules/calendar/components/CalendarWorkspace/WorkspaceNotices.tsx":
    "says that a mark is only in this browser",
  "/src/modules/calendar/components/CalendarList/RemoveCalendarSheetUI.tsx":
    "the sentence about the other devices",
  "/src/modules/calendar/components/SubjectEditorSheet/SubjectEditorSheet.tsx":
    "on the item that is too long",
  "/src/modules/calendar/components/PersonalEvents/PersonalEventDetailSheetUI.tsx":
    "on the item that is too long",
  "/src/modules/calendar/components/Tasks/TaskRow.tsx":
    "on the item that is too long",
}

/** The account's screens, and the page that deletes one, which nothing links. */
const OWN_CATALOGS = new Set<string>(["account", "accountDeletion"])

/** Texts outside these catalogs that may use the word. */
const TEXTS: Readonly<Record<string, string>> = {
  "about:openSource.body": "says that there is none",
  "about:process.connection.title": "the word in another sense",
  "assistant:steps.adeShare.selectGroups.description":
    "the sign-in of the school, not ours",
  "home:features.tasks.body": "the word in another sense",
  "home:features.tasks.screenshotAlt": "the word in another sense",
  "home:features.today.alt": "the word in another sense",
  "home:privacy.body": "says that there is none",
  "home:privacy.title": "says that there is none",
  "privacyPolicy:retention.items.identifiers": "the word in another sense",
  "privacyPolicy:rights.body": "says that there is none",
  "privacyPolicy:summary.points.noAccount": "says that there is none",
  "school:about.why.highlights.noAccount": "says that there is none",
  "school:campuses.description": "the word in another sense",
  "school:campuses.descriptionInContext": "the word in another sense",
  "school:faq.items.offline.answer": "the word in another sense",
  "support:import.intro": "says that there is none",
  "support:version4.items.keepOpen": "the word in another sense",
}

/**
 * What we publish about the optional account, hidden until
 * `ACCOUNT_TEXTS_DATE` (client-core) is set. `published-texts.test.ts` keeps
 * each of these texts on a line of published-texts.md, except the headings,
 * which have none.
 */
const PUBLISHED = new Set(
  [
    ...readFileSync(
      join(
        import.meta.dirname,
        "../../../../docs/projects/cloud-sync/published-texts.md",
      ),
      "utf8",
    ).matchAll(/^\| (?:PP|SU|WE)\d+ +\| `(\w+)\.([\w.]+)`/gm),
  ].map(([, name, key]) => `${name}:${key}`),
)
const PUBLISHED_HEADING =
  /[tT]itleWith(?:out)?Account$|^privacyPolicy:(?:account\.(?:id|(?:\w+\.)?title)|retention\.groups\.\w+)$|^support:sections\.(?:signIn|deletion)\.(?:id|title)$|^school:about\.why\.highlights\.optionalAccount$/
const isPublishedLater = (key: string) =>
  PUBLISHED.has(key) || PUBLISHED_HEADING.test(key)

const messages = (node: unknown, path: string): [string, string][] =>
  typeof node === "string"
    ? [[path, node]]
    : Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
        messages(value, path.endsWith(":") ? path + key : `${path}.${key}`),
      )
const ACCOUNT_WORDS =
  /\bcomptes?\b|\baccounts?\b|\bse connecter\b|\bconnexion\b|\bsign(ed)?[ -](in|out)\b|\blog ?in\b/i

describe("the places that mention the account", () => {
  it("are the files of this list", () => {
    expect(
      shippedWith(
        /modules\/account\/|useTranslation\([^)]*["']account["']|["']account:/,
      )
        .filter((path) => !path.startsWith("/src/modules/account/"))
        .filter((path) => path !== "/src/locales/index.ts")
        .toSorted(),
    ).toEqual(Object.keys(PLACES).toSorted())
  })

  it("are the texts of this list, and those published on a later day", () => {
    const found = SUPPORTED_LANGUAGES.flatMap((language) =>
      NAMESPACES.filter((name) => !OWN_CATALOGS.has(name))
        .flatMap((name) => messages(resources[language][name], `${name}:`))
        .filter(([, text]) => ACCOUNT_WORDS.test(text))
        .map(([key]) => key),
    ).filter((key) => !isPublishedLater(key))
    expect([...new Set(found)].toSorted()).toEqual(
      Object.keys(TEXTS).toSorted(),
    )
  })

  it("never hold the stand-in of the stories and the tests", () => {
    expect(shippedWith(/sync\/testing|account\/testing|\.\/testing/)).toEqual(
      [],
    )
  })
})

const opened = vi.spyOn(accountSource, "openAccount")

const openCalendar = async (accountSwitch?: "on") => {
  window.__TIMECALENDAR_ENV__ = accountSwitch
    ? { VITE_ACCOUNT_SIGN_IN: accountSwitch }
    : {}
  await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
  await userEvent.click(await screen.findByRole("button", { name: "Menu" }))
  return screen.findByRole("menu")
}

describe("the calendar", () => {
  beforeEach(async () => {
    opened.mockReset().mockResolvedValue(null)
    screens.loads = 0
    answerNothingOffered()
    await openTestWorkspace()
  })

  it("says nothing about an account while the switch is off, asks nothing and loads nothing", async () => {
    // The real one.
    opened.mockReset()
    await openCalendar()
    await waitFor(() => expect(opened).toHaveBeenCalledOnce())
    await expect(opened.mock.results[0]!.value).resolves.toBeNull()
    expect(document.body).not.toHaveTextContent(/compte|synchron|connect/i)
    expect(asked).not.toHaveBeenCalled()
    expect(screens.loads).toBe(0)
  })

  it("says nothing either when it is on without an account to open", async () => {
    await openCalendar("on")
    await waitFor(() => expect(opened).toHaveBeenCalledOnce())
    expect(document.body).not.toHaveTextContent(/compte|synchron|connect/i)
    expect(screens.loads).toBe(0)
  })

  it("stays usable, and shows nothing, when the account cannot be opened", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue(undefined)
    opened.mockRejectedValue(new TypeError("lea.m@example.fr"))
    await openCalendar("on")
    await waitFor(() =>
      expect(logged.mock.calls).toEqual([["[account] open: TypeError"]]),
    )
    logged.mockRestore()
    expect(screen.getByRole("menu")).toBeVisible()
    expect(document.body).not.toHaveTextContent(/compte|synchron|connect/i)
  })

  it("offers the account in the menu and on the empty calendar", async () => {
    opened.mockResolvedValue(makeAccount())
    const menu = await openCalendar("on")
    const item = await screen.findByRole("menuitem", {
      name: "Compte et synchronisation",
    })
    expect(menu).toContainElement(item)
    expect(screen.getByText("J’ai déjà un compte TimeCalendar")).toBeVisible()

    item.focus()
    await userEvent.keyboard("{Enter}")
    await screen.findByRole("dialog", { name: "Compte et synchronisation" })
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus()
  })

  it("gives its place to a page once the account has left", async () => {
    const account = makeAccount({ state: STATES.upToDate })
    opened.mockResolvedValue(account)
    await openCalendar("on")
    await screen.findByRole("menuitem", { name: /^Compte et synchronisation/ })
    account.leave({ because: "otherAccount" })
    const page = await screen.findByRole("main", {
      name: "Un autre compte est connecté",
    })
    expect(screen.getAllByRole("main")).toEqual([page])
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("gives its place to the question about another account, and names nothing", async () => {
    const question = makeQuestion()
    opened.mockResolvedValue(makeAccount({}, {}, { question }))
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
    await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
    const page = await screen.findByRole("main", {
      name: "Un autre compte est déjà ici",
    })
    expect(screen.getAllByRole("main")).toEqual([page])
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull()
  })

  it("asks before a calendar leaves every device, or hides it", async () => {
    opened.mockResolvedValue(makeAccount({ state: STATES.upToDate }))
    await workspaceActions.addCalendar({ token: "token", name: "TD2 Info" })
    const algo = makeEventData({ title: "Algo TD" })
    await workspaceActions.applySyncResults(
      [makeSynced("token", "TD2 Info", [algo])],
      "2026-12-14T06:00:00.000Z",
    )
    await workspaceActions.addTask({ ...algo, calendarId: "token" }, "Lire")
    workspaceActions.setPreferences({ sidebarOpen: true })
    await openCalendar("on")
    await screen.findByRole("menuitem", { name: /^Compte et synchronisation/ })
    await userEvent.keyboard("{Escape}")
    const sidebar = within(
      await screen.findByRole("complementary", { name: /Calendriers/ }),
    )
    expect(sidebar.getByText(/^Enregistré dans votre compte/)).toBeVisible()

    await userEvent.click(
      sidebar.getByRole("button", { name: /^Options .*TD2 Info/ }),
    )
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Supprimer" }),
    )
    const dialog = within(
      await screen.findByRole("dialog", { name: /^Supprimer/ }),
    )
    dialog.getByText(
      "Il sera supprimé de tous vos appareils connectés à ce compte. 1 tâche liée à ses cours restera dans « Tâches sans cours ».",
    )
    await userEvent.click(
      dialog.getByRole("button", { name: "Masquer plutôt" }),
    )
    await waitFor(() =>
      expect(useWorkspaceStore.getState().calendars).toMatchObject([
        { name: "TD2 Info", visible: false },
      ]),
    )
  })
})
