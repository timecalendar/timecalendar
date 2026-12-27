import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import examples from "@timecalendar/client-core/examples/repeats.json"
import {
  IDENTITIES,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"
import { i18n } from "@/lib/i18n"
import type { StoredEvents } from "@/modules/calendar/business/eventDates"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
} from "@/modules/calendar/testing/weeklySeries"
import type { Rest } from "@/modules/sync/session/accountSession"
import {
  dialog,
  gonePage,
  leaveWithEscape,
  menuItem,
  names,
  open,
  openSheet,
  press,
  reload,
} from "../testing/accountTests"
import type { AccountSession } from "../data/accountSource"
import { NO_REST } from "../testing/fakeAccount"
import { openStoredSeries, openUnsentItems } from "../testing/unsentItems"

const tooMany = (waiting: number) => ({
  ...NOT_IN_ACCOUNT,
  waiting: Array.from({ length: waiting }, (_, index) => ({
    kind: "task" as const,
    record: String(index),
  })),
  count: waiting + NOT_IN_ACCOUNT.refused.length,
})

describe("a session that has ended", () => {
  it.each([
    ["google", "avec Google : lea.m@example.fr"],
    ["email", "avec une adresse e-mail : lea.m@example.fr"],
    ["appleHidden", "avec Apple (adresse masquée)"],
  ] as const)("says who was signed in with %s", async (method, text) => {
    const { client } = open(
      { state: STATES.upToDate },
      { identity: IDENTITIES[method] },
    )
    const sheet = await openSheet()
    expect(sheet).toHaveTextContent(`Vous êtes connecté ${text}`)
    client.show({ state: STATES.sessionEnded })
    await waitFor(() =>
      expect(sheet).toHaveTextContent(`Vous étiez connecté ${text}`),
    )
    expect(sheet).not.toHaveTextContent("Vous êtes connecté")
  })
})

/** The focus is on what the button has just changed. */
const expectNews = (alert: HTMLElement) =>
  waitFor(() => expect(document.activeElement).toContainElement(alert))

const askToSignOut = async () => {
  await openSheet()
  await press("Se déconnecter")
  return dialog("Se déconnecter de ce navigateur ?")
}

describe("signing out", () => {
  it("counts everything that is not in the account, refused items included", async () => {
    open({ state: STATES.waiting, notInAccount: NOT_IN_ACCOUNT })
    const sheet = await askToSignOut()
    // True with a loss too.
    expect(sheet).toHaveTextContent(
      "Vos données seront retirées de cet ordinateur. Votre compte ne change pas.",
    )
    const warning = within(sheet).findByRole("alert")
    expect(await warning).toHaveTextContent(
      "3 modifications ne sont pas dans votre compte. Si vous continuez, elles seront perdues.",
    )
    await leaveWithEscape("Se déconnecter de ce navigateur ?")
    expect(screen.getByRole("button", { name: "Se déconnecter" })).toHaveFocus()
  })

  it("asks again with the new number, and erases only what was shown", async () => {
    const account = open({
      state: STATES.waiting,
      notInAccount: NOT_IN_ACCOUNT,
    })
    const end = vi.spyOn(account.session, "end")
    const question = within(await askToSignOut())
    await question.findByText(/^3 modifications/)
    account.client.show({ notInAccount: tooMany(3) })

    // What removes edits for good carries a bin.
    const anyway = question.getByRole("button", { name: "Retirer quand même" })
    expect(within(anyway).getByTestId("DeleteOutlineRoundedIcon")).toBeVisible()
    await press("Retirer quand même")
    await question.findByText(/^4 modifications/)
    // The same key pressed twice does not confirm the new number.
    await expectNews(question.getByRole("alert"))
    await userEvent.keyboard("{Enter}")
    expect(names(account)).toEqual(["prepareSignOut", "signOut"])
    expect(end).not.toHaveBeenCalled()

    await press("Retirer quand même")
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent(
      "Google reste peut-être connecté sur cet ordinateur",
    )
    expect(end).toHaveBeenCalledOnce()
    expect(reload).not.toHaveBeenCalled()
    await press("Terminé")
    expect(reload).toHaveBeenCalledOnce()
  })

  it("counts what this browser keeps for the same account, and ends that first", async () => {
    const kept = { ...NO_REST, unsent: 2 }
    const more = { ...NO_REST, unsent: 3 }
    const endRest = vi
      .fn<AccountSession["endRest"]>()
      .mockResolvedValueOnce(more)
      .mockResolvedValue(null)
    const account = open(
      { state: STATES.waiting, notInAccount: NOT_IN_ACCOUNT },
      { readRest: () => Promise.resolve(kept), endRest },
    )
    const question = within(await askToSignOut())
    await question.findByText(/^5 modifications/)
    await press("Retirer quand même")
    await question.findByText(/^6 modifications/)
    expect(names(account)).toEqual(["prepareSignOut"])
    await press("Retirer quand même")
    await gonePage("Vous êtes déconnecté.")
    expect(endRest.mock.calls).toEqual([[kept], [more]])
    expect(names(account)).toEqual(["prepareSignOut", "signOut"])
  })

  it("says that a copy set aside is lost, or put back", async () => {
    open(
      {
        state: {
          ...STATES.upToDate,
          setAside: { savedAt: "2026-03-12T07:30:00Z" },
        },
        notInAccount: { waiting: [], refused: [], count: 0 },
      },
      { readRest: () => Promise.resolve({ ...NO_REST, aside: 2 }) },
    )
    const question = within(await askToSignOut())
    await question.findByText(/^2 modifications ne sont pas/)
    expect(
      question.getByRole("button", {
        name: "Remettre les données d’avant le 12 mars",
      }),
    ).toBeEnabled()
    // There is nothing to send again.
    expect(question.queryByRole("button", { name: "Réessayer" })).toBeNull()
  })

  it("asks at once when the student comes for that", async () => {
    const account = open({ state: STATES.upToDate }, { arrival: "signOut" })
    await dialog("Se déconnecter de ce navigateur ?")
    expect(names(account)).toEqual(["prepareSignOut"])
    await press("Se déconnecter")
    await gonePage("Vous êtes déconnecté.")
  })

  it("shows the items instead of trying again when only refused ones are left", async () => {
    open({
      state: STATES.itemsRefused,
      refused: REFUSED,
      notInAccount: { ...NOT_IN_ACCOUNT, waiting: [], count: 1 },
    })
    const question = within(await askToSignOut())
    await question.findByText(/^1 modification /)
    expect(question.queryByRole("button", { name: "Réessayer" })).toBeNull()
    await press("Voir")
    expect(
      await dialog("1 élément est trop long pour être synchronisé."),
    ).toHaveTextContent("Dentiste")
  })

  it("tries again to send what waits", async () => {
    const account = open({
      state: STATES.offline,
      notInAccount: NOT_IN_ACCOUNT,
    })
    const question = within(await askToSignOut())
    await question.findByRole("alert")
    account.client.show({
      notInAccount: { waiting: [], refused: [], count: 0 },
    })
    await press("Réessayer")
    await waitFor(() => expect(question.queryByRole("alert")).toBeNull())
    expect(
      question.getByRole("button", { name: "Se déconnecter" }),
    ).toBeEnabled()
    expect(question.getByRole("status")).toHaveTextContent(
      "Vos modifications ont été envoyées.",
    )
  })

  it.each([
    [IDENTITIES.google, ["#google-again"]],
    // Nobody knows the last way in.
    [null, ["#google-again", "#apple-again", "#email-again"]],
  ] as const)(
    "signs in again instead when the session has ended",
    async (identity, hrefs) => {
      open(
        { state: STATES.sessionEnded, notInAccount: tooMany(2) },
        { identity },
      )
      const question = within(await askToSignOut())
      await question.findByText(/^3 modifications/)
      const links = question.getAllByRole("link")
      expect(links.map((link) => link.getAttribute("href"))).toEqual(hrefs)
      expect(question.queryByRole("button", { name: "Réessayer" })).toBeNull()
      question.getByRole("button", { name: "Retirer quand même" })
      question.getByRole("button", { name: "Annuler" })
    },
  )

  it("says once each time that it could not send what waits", async () => {
    open({ state: STATES.offline, notInAccount: NOT_IN_ACCOUNT })
    const question = within(await askToSignOut())
    await question.findByRole("alert")
    // A screen reader only reads what changes in a region that was there.
    const region = question.getByRole("status")
    expect(region).toBeEmptyDOMElement()
    const heard: string[] = []
    const observer = new MutationObserver(() => {
      if (region.textContent) heard.push(region.textContent)
    })
    observer.observe(region, { childList: true, characterData: true })
    for (const times of [1, 2]) {
      await press("Réessayer")
      await waitFor(() =>
        expect(heard).toEqual(
          Array<string>(times).fill("Tout n’a pas pu être envoyé."),
        ),
      )
    }
    observer.disconnect()
  })

  it("puts back the data set aside, with the same warning", async () => {
    const account = open({
      state: {
        ...STATES.waiting,
        setAside: {
          savedAt: "2026-03-12T07:30:00Z",
        },
      },
      notInAccount: NOT_IN_ACCOUNT,
    })
    const question = within(await askToSignOut())
    await question.findByText(/^3 modifications/)
    account.client.show({ notInAccount: tooMany(4) })
    await press("Remettre les données d’avant le 12 mars")
    await question.findByText(/^5 modifications/)
    await press("Remettre les données d’avant le 12 mars")
    await gonePage("Vous êtes déconnecté.")
    expect(names(account)).toEqual(["prepareSignOut", "putBack", "putBack"])
  })
})

describe("the calendar of before", () => {
  const setAside = { savedAt: "2026-03-12T07:30:00Z" }

  /** What the question says and offers, once it is read. */
  const readQuestion = async (rest: Partial<Rest>, isLosing: boolean) => {
    open(
      {
        state: { ...STATES.upToDate, setAside },
        notInAccount: isLosing
          ? NOT_IN_ACCOUNT
          : { waiting: [], refused: [], count: 0 },
      },
      { readRest: () => Promise.resolve({ ...NO_REST, ...rest }) },
    )
    const sheet = await askToSignOut()
    const question = within(sheet)
    const leave = isLosing ? "Retirer quand même" : "Se déconnecter"
    await waitFor(() =>
      expect(question.getByRole("button", { name: leave })).toBeEnabled(),
    )
    return {
      buttons: question
        .getAllByRole("button")
        .map(({ textContent }) => textContent)
        .filter((name) => name),
      saysItReturns: sheet.textContent.includes(
        "Le calendrier affichera ce que ce navigateur contenait avant votre connexion.",
      ),
      hint: question
        .queryByRole("button", { name: /^Remettre/ })
        ?.getAttribute("aria-describedby"),
    }
  }
  const PUT_BACK = "Remettre les données d’avant le 12 mars"

  it.each([false, true])(
    "has no button when it returns by itself, with a loss: %s",
    async (isLosing) => {
      const { buttons, saysItReturns } = await readQuestion(
        { comesBack: true },
        isLosing,
      )
      expect(buttons).toEqual(
        isLosing
          ? ["Réessayer", "Retirer quand même", "Annuler"]
          : ["Annuler", "Se déconnecter"],
      )
      expect(saysItReturns).toBe(true)
    },
  )

  it.each([false, true])(
    "has a button when it does not, or when nobody knows, with a loss: %s",
    async (isLosing) => {
      const { buttons, saysItReturns, hint } = await readQuestion({}, isLosing)
      expect(buttons).toEqual(
        isLosing
          ? ["Réessayer", "Retirer quand même", PUT_BACK, "Annuler"]
          : ["Se déconnecter", PUT_BACK, "Annuler"],
      )
      expect(saysItReturns).toBe(false)
      expect(document.getElementById(hint!)).toHaveTextContent(
        "Vous serez déconnecté, et ces données reviendront dans ce navigateur.",
      )
    },
  )

  it("offers no copy to put back when nothing of it is left", async () => {
    const { buttons, saysItReturns } = await readQuestion(
      { hasBefore: false },
      false,
    )
    expect(buttons).toEqual(["Annuler", "Se déconnecter"])
    expect(saysItReturns).toBe(false)
  })

  it("is announced once the student is signed out", async () => {
    const account = open({ state: STATES.upToDate })
    await openSheet()
    account.leave({ because: "signedOut", hasBefore: true })
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent(
      "Le calendrier affichera ce que ce navigateur contenait avant votre connexion.",
    )
  })
})

const buttons = (question: HTMLElement) =>
  ["Voir", "Réessayer"].filter((name) =>
    within(question).queryByRole("button", { name }),
  )

describe("signing out with texts still offered", () => {
  it("names the texts still offered, to copy there, when nothing else is left", async () => {
    const account = open({ state: STATES.upToDate, offers: OFFERS })
    const sheet = await askToSignOut()
    const question = within(sheet)
    await question.findByText(/^2 modifications/)
    const [event, task] = question
      .getAllByRole("listitem")
      .map(({ textContent }) => textContent)
    expect(event).toMatch(
      /^Événement personnel : Dentiste\nVen\. 20 mars 2026, .*\nApporter la carte Vitale$/,
    )
    expect(task).toBe("Tâche : Rendre le TP avant midi")
    expect(buttons(sheet)).toEqual([])
    // It gives a clipboard to the page.
    userEvent.setup()
    await press("Copier les textes")
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe(
        `${event}\n\n${task}`.replaceAll(
          /Événement personnel : |Tâche : /g,
          "",
        ),
      ),
    )
    await press("Retirer quand même")
    await gonePage("Vous êtes déconnecté.")
    expect(names(account)).toEqual(["prepareSignOut", "signOut"])
  })

  it.each([
    ["with items that wait", NOT_IN_ACCOUNT, "4", ["Réessayer"]],
    [
      "with refused items only",
      { ...NOT_IN_ACCOUNT, waiting: [], count: 1 },
      "2",
      ["Voir"],
    ],
  ] as const)(
    "names the texts still offered %s, and an item of two lists once",
    async (_, notInAccount, count, shown) => {
      const close = await openUnsentItems()
      const { record } = NOT_IN_ACCOUNT.refused[0]!
      const offers = [{ ...OFFERS[0]!, record }, OFFERS[1]!]
      open({ state: STATES.waiting, notInAccount, offers })
      const sheet = await askToSignOut()
      const question = within(sheet)
      await question.findByText(new RegExp(`^${count} modifications`))
      expect(question.getAllByRole("listitem")).toHaveLength(Number(count))
      expect(question.getAllByText(/Dentiste$/)).toHaveLength(1)
      question.getByText("Tâche : Rendre le TP avant midi")
      expect(buttons(sheet)).toEqual(shown)
      await close()
    },
  )
})

describe("the list of what would be lost", () => {
  it("says that an event repeats", async () => {
    const [event] = OFFERS
    const fields = { ...event!.fields, repeat: examples.rule }
    open({ state: STATES.upToDate, offers: [{ ...event!, fields }] })
    const line = await within(await askToSignOut()).findByRole("listitem")
    expect(line).toHaveTextContent(/Dentiste Ven. 20 mars .* Tous les jeudis/)
  })

  describe("the dates of a series", () => {
    const markOf = (day: string) => ({
      kind: "dateMark",
      record: getDerivedId("dateMark", BASKET.id, day),
    })
    const CHANGED = { kind: "personalEvent", record: ON_FRIDAY.id }
    const REMOVED_DAY = "2026-11-05"
    const removed = [hideDate(REMOVED_DAY)]
    const askWith = async (
      stored: Partial<StoredEvents>,
      waiting: readonly { kind: string; record: string }[],
    ) => {
      const close = await openStoredSeries(stored)
      const notInAccount = {
        ...NOT_IN_ACCOUNT,
        waiting,
        refused: [],
        count: waiting.length,
      }
      open({ state: STATES.waiting, notInAccount })
      const question = within(await askToSignOut())
      await question.findByText(/ dans votre compte\. Si vous continuez/)
      const lines = question
        .queryAllByRole("listitem")
        .map(({ textContent }) => textContent)
      return { question, lines, close }
    }

    it("names a removed date and a changed one, on the day that the student saw", async () => {
      const { question, lines, close } = await askWith(
        {
          rows: [BASKET, ON_FRIDAY],
          marks: [hideDate("2026-10-22"), ...removed],
        },
        [CHANGED, markOf("2026-10-22"), markOf(REMOVED_DAY)],
      )
      expect(lines).toEqual([
        expect.stringMatching(/^Événement personnel : Basket\nVen\. 23 oct/),
        expect.stringMatching(/^Date modifiée : Basket\nJeu\. 22 oct/),
        expect.stringMatching(/^Date supprimée : Basket\nJeu\. 5 nov/),
      ])
      expect(question.queryByText(/^Et \d/)).toBeNull()
      // It gives a clipboard to the page.
      userEvent.setup()
      await press("Copier les textes")
      // The student typed the event. Alone, the name of a removed date says nothing.
      const copied = await navigator.clipboard.readText()
      expect(copied).toMatch(/^Basket\nVen\. 23 oct/)
      expect(copied).not.toMatch(/22 oct|nov/)
      await close()
    })

    it("has its day in the language of the page", async () => {
      const stored = { rows: [BASKET, ON_FRIDAY], marks: removed }
      const waiting = [CHANGED, markOf(REMOVED_DAY)]
      const { question, close } = await askWith(stored, waiting)
      await act(() => i18n.changeLanguage("en"))
      const lines = question.getAllByRole("listitem")
      expect(lines.map(({ textContent }) => textContent)).toEqual([
        expect.stringMatching(/^Personal event: Basket\nFri, Oct 23, 2026, /),
        expect.stringMatching(/^Deleted date: Basket\nThu, Nov 5, 2026, /),
      ])
      await act(() => i18n.changeLanguage("fr"))
      await close()
    })

    /** The series from this day on, under another title. */
    const laterFrom = (day: string): StoredEvents["rows"][number] => ({
      ...BASKET,
      id: "later",
      title: "Handball",
      time: {
        start: `${day}T17:30:00.000Z`,
        end: `${day}T19:00:00.000Z`,
      },
      repeat: { ...BASKET.repeat!, from: day },
      partOf: { event: BASKET.id, day },
    })
    const repeat = { ...BASKET.repeat!, shift: 1 }
    const time = {
      start: "2026-10-16T16:30:00.000Z",
      end: "2026-10-16T18:00:00.000Z",
    }
    it.each<[string, StoredEvents["rows"], RegExp]>([
      [
        "a series that was moved to Fridays",
        [{ ...BASKET, time, repeat: { ...repeat, from: "2026-10-16" } }],
        /^Date supprimée : Basket\nVen\. 6 nov/,
      ],
      [
        "a rule of a later version",
        [{ ...BASKET, repeat: { pattern: "laterPattern" } }],
        /^Date supprimée$/,
      ],
      ["a series that is gone", [], /^Date supprimée$/],
      [
        "a part that is gone, beside a later one with another title",
        [laterFrom("2026-11-12")],
        /^Date supprimée$/,
      ],
      [
        "a later part with another title",
        [BASKET, laterFrom(REMOVED_DAY)],
        /^Date supprimée : Handball\nJeu\. 5 nov/,
      ],
    ])("has the words for %s", async (_, rows, line) => {
      const stored = { rows, marks: removed }
      const waiting = [markOf(REMOVED_DAY)]
      const { question, lines, close } = await askWith(stored, waiting)
      expect(lines).toEqual([expect.stringMatching(line)])
      expect(
        question.queryByRole("button", { name: "Copier les textes" }),
      ).toBeNull()
      await close()
    })

    it("only counts a date that is back", async () => {
      const { question, lines, close } = await askWith(
        {
          rows: [BASKET, ON_FRIDAY],
          marks: [{ ...hideDate(REMOVED_DAY), hidden: false }],
        },
        [CHANGED, markOf(REMOVED_DAY)],
      )
      expect(lines).toHaveLength(1)
      question.getByText("Et 1 autre modification.")
      await close()
    })
  })

  const others = (count: number) =>
    count === 1
      ? "Et 1 autre modification."
      : `Et ${count} autres modifications.`
  const deleted = { kind: "subject", record: "maths" } as const

  it.each([
    ["nothing else", {}, [], 0],
    ["another tab", { unsent: 2 }, [], 2],
    ["a deletion", {}, [deleted], 1],
    ["a copy set aside", { aside: 3 }, [], 3],
    ["all of it", { unsent: 2, aside: 3 }, [deleted], 6],
  ] as const)(
    "makes the number with the line under it, and %s",
    async (_, rest, more, missing) => {
      const close = await openUnsentItems()
      const notInAccount = {
        ...NOT_IN_ACCOUNT,
        waiting: [...NOT_IN_ACCOUNT.waiting, ...more],
        count: NOT_IN_ACCOUNT.count + more.length,
      }
      open(
        { state: STATES.waiting, notInAccount },
        { readRest: () => Promise.resolve({ ...NO_REST, ...rest }) },
      )
      const question = within(await askToSignOut())
      const lines = await question.findAllByRole("listitem")
      expect(lines.map(({ textContent }) => textContent)).toEqual([
        expect.stringMatching(/^Matière : Anglais\nOral le 12 mai/),
        "Tâche : Apporter la carte Vitale",
        expect.stringMatching(/^Événement personnel : Dentiste\n/),
      ])
      // Outside of the part that scrolls, which hides the end of a long list.
      const list = question.getByRole("region")
      expect(within(list).queryByText(/^Et \d/)).toBeNull()
      expect(question.queryByText(/^Et \d/)?.textContent).toBe(
        missing ? others(missing) : undefined,
      )
      question.getByText(new RegExp(`^${3 + missing} modifications ne`))
      await close()
    },
  )
})

describe("the page of an account that has left", () => {
  it.each([
    [
      "somebody else signed in",
      { because: "otherAccount" },
      "Un autre compte est connecté",
      "Cette page ne montre plus le compte précédent. Pour le retrouver, reconnectez-vous avec ce compte.",
      "Ouvrir le calendrier",
    ],
    [
      "another tab signed out",
      { because: "signedOut" },
      "Vous êtes déconnecté.",
      "Google reste peut-être connecté",
      "Terminé",
    ],
    [
      "the session is over, with the box unticked",
      { because: "sessionOver" },
      "Vous êtes déconnecté.",
      "Sans « Rester connecté », une session dure 12 heures au plus. Votre compte ne change pas.",
      "Terminé",
    ],
    [
      "the account was deleted elsewhere",
      { because: "deleted" },
      "Compte et synchronisation",
      "Ce compte a été supprimé. Ses données ont été retirées de ce navigateur.",
      "Terminé",
    ],
  ] as const)(
    "gives its place to a page when %s",
    async (_, left, title, text, button) => {
      const account = open({ state: STATES.upToDate })
      const end = vi.spyOn(account.session, "end")
      await openSheet()
      account.leave(left)
      const page = within(await gonePage(title))
      page.getByText(new RegExp(`^${text}`))
      expect(page.queryByRole("alert")).toBeNull()
      expect(page.queryByText(/^Google/) !== null).toBe(
        title === "Vous êtes déconnecté.",
      )
      expect(page.queryByText(/12 heures/) !== null).toBe(
        left.because === "sessionOver",
      )
      // Nobody can sign in from there: it may be somebody else's computer.
      expect(page.queryByRole("link")).toBeNull()
      expect(page.getAllByRole("button")).toHaveLength(1)
      await press(button)
      expect(reload).toHaveBeenCalledOnce()
      // The session is the other person's, or already over.
      expect(end).not.toHaveBeenCalled()
      expect(names(account)).toEqual([])
    },
  )
})

describe("what a sign-out leaves", () => {
  it("warns about the other tabs, without a number", async () => {
    open(
      { state: STATES.upToDate },
      { readRest: () => Promise.resolve({ ...NO_REST, hasOtherTabs: true }) },
    )
    const question = within(await askToSignOut())
    expect(await question.findByRole("alert")).toHaveTextContent(
      /^TimeCalendar est ouvert dans d’autres onglets\. Ils seront vidés aussi, et ce qu’ils n’ont pas encore envoyé sera perdu\.$/,
    )
  })

  it("waits to know about the other tabs before it signs out", async () => {
    const rest = Promise.withResolvers<Rest>()
    const account = open(
      { state: STATES.upToDate },
      { readRest: () => rest.promise },
    )
    const question = within(await askToSignOut())
    await waitFor(() => expect(names(account)).toEqual(["prepareSignOut"]))
    const confirm = question.getByRole("button", { name: "Se déconnecter" })
    expect(confirm).toBeDisabled()
    rest.resolve(NO_REST)
    await waitFor(() => expect(confirm).toBeEnabled())
    expect(question.queryByRole("alert")).toBeNull()
  })

  it("asks again when a tab was opened since", async () => {
    const endRest = vi
      .fn<AccountSession["endRest"]>()
      .mockResolvedValueOnce({ ...NO_REST, hasOtherTabs: true })
      .mockResolvedValue(null)
    const account = open({ state: STATES.upToDate }, { endRest })
    const question = within(await askToSignOut())
    await press("Se déconnecter")
    await expectNews(await question.findByRole("alert"))
    await userEvent.keyboard("{Enter}")
    expect(names(account)).toEqual(["prepareSignOut"])
    await press("Se déconnecter")
    await gonePage("Vous êtes déconnecté.")
  })

  it.each([
    [1, "1 modification n’avait pas été envoyée. Elle est perdue."],
    [2, "2 modifications n’avaient pas été envoyées. Elles sont perdues."],
  ])("says that %i edits are lost", async (lost, text) => {
    const { leave } = open({ state: STATES.upToDate })
    await menuItem()
    leave({ lost })
    expect(await gonePage("Vous êtes déconnecté.")).toHaveTextContent(text)
    leave({ because: "deleted", lost })
    expect(await gonePage("Compte et synchronisation")).toHaveTextContent(text)
    leave({ because: "otherAccount", lost })
    expect(await gonePage("Un autre compte est connecté")).toHaveTextContent(
      text,
    )
  })

  it("says when data may still be here, and tries again", async () => {
    const { session } = open(
      { state: STATES.upToDate },
      {},
      { end: { isCleaned: false } },
    )
    await askToSignOut()
    await press("Se déconnecter")
    const page = await gonePage("La déconnexion n’est pas terminée")
    const text =
      "Des données sont peut-être encore dans ce navigateur. Réessayez."
    expect(within(page).getByRole("alert")).toHaveTextContent(text)
    expect(page).toHaveTextContent("Google reste peut-être connecté")
    // Nothing loads this page again before the data is gone.
    expect(within(page).getAllByRole("button")).toHaveLength(1)

    vi.spyOn(session.left, "clean").mockResolvedValueOnce()
    await press("Réessayer")
    await waitFor(() => expect(within(page).getByRole("alert")).toHaveFocus())
    expect(within(page).getByRole("alert")).toHaveTextContent(text)
    await press("Réessayer")
    await gonePage("Vous êtes déconnecté.")
    expect(reload).not.toHaveBeenCalled()
    await press("Terminé")
    expect(reload).toHaveBeenCalledOnce()
  })
})

it("says when this browser has no room for the data that comes back", async () => {
  open(
    { state: STATES.upToDate },
    {},
    { left: { isCleaned: false, isFull: true } },
  )
  const page = await gonePage("La déconnexion n’est pas terminée")
  expect(within(page).getByRole("alert")).toHaveTextContent(
    "Le stockage de ce navigateur est plein : les données d’avant n’ont pas encore été remises, mais elles sont gardées. Libérez de la place, puis réessayez.",
  )
  await press("Réessayer")
  await gonePage("Vous êtes déconnecté.")
})

describe("a sign-out that our server did not hear", () => {
  it("says that the data is gone, and lets the student go on", async () => {
    open(
      { state: STATES.upToDate },
      {},
      { end: { isCleaned: false, isRemovedHere: true } },
    )
    await askToSignOut()
    await press("Se déconnecter")
    const page = await gonePage("La déconnexion n’est pas terminée")
    expect(within(page).getByRole("alert")).toHaveTextContent(
      "Vos données ont été retirées de ce navigateur. Sur un ordinateur partagé, réessayez avant de partir.",
    )
    await press("Terminé")
    expect(reload).toHaveBeenCalledOnce()
  })
})

describe("signing out the other devices", () => {
  it("signs out the other devices, and the focus comes back", async () => {
    const signOutOthers = vi.fn(() => Promise.resolve())
    const said = vi.spyOn(toast, "success")
    open({ state: STATES.upToDate }, { signOutOthers })
    await openSheet()
    await press("Déconnecter mes autres appareils")
    await dialog("Déconnecter mes autres appareils")
    await press("Déconnecter mes autres appareils")
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Déconnecter mes autres appareils",
        }),
      ).toBeNull(),
    )
    expect(signOutOthers).toHaveBeenCalledOnce()
    expect(said.mock.calls).toEqual([
      ["Vos autres appareils seront déconnectés dans 5 minutes au plus."],
    ])
    expect(
      screen.getByRole("button", { name: "Déconnecter mes autres appareils" }),
    ).toHaveFocus()
  })

  it("says that the other devices may still be signed in, and tries again", async () => {
    const name = "Déconnecter mes autres appareils"
    const signOutOthers = vi
      .fn(() => Promise.resolve())
      .mockRejectedValueOnce(new Error("offline"))
    const failed = vi.spyOn(toast, "error")
    open({ state: STATES.upToDate }, { signOutOthers })
    await openSheet()
    await press(name)
    const question = await dialog(name)
    await press(name)
    expect(await within(question).findByRole("alert")).toHaveTextContent(
      "Vos autres appareils sont peut-être encore connectés. Réessayez.",
    )
    expect(question).toBeVisible()
    expect(failed).not.toHaveBeenCalled()

    // Closed, it is read. The next time, the question starts again.
    await leaveWithEscape(name)
    await press(name)
    expect(within(await dialog(name)).queryByRole("alert")).toBeNull()
    await press(name)
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name })).toBeNull(),
    )
    expect(signOutOthers).toHaveBeenCalledTimes(2)
  })
})

const askToDelete = async () => {
  await openSheet()
  await press("Supprimer mon compte")
  return dialog("Supprimer votre compte ?")
}

describe("deleting the account", () => {
  const stillThere =
    "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez."

  it("says that nothing was deleted when our server says so", async () => {
    const account = open(
      { state: STATES.upToDate },
      { deleteAccount: () => Promise.resolve("notDeleted") },
    )
    const question = within(await askToDelete())
    await press("Supprimer mon compte")
    expect(await question.findByRole("alert")).toHaveTextContent(stillThere)
    expect(names(account)).toEqual([])
  })

  const OTHER =
    "Apple a répondu pour un autre compte. Rien n’a été supprimé. Réessayez avec l’identifiant Apple de ce compte, ou supprimez sans cette étape."
  const CONFIRMED = "Apple a confirmé. Votre compte n’est pas encore supprimé."

  it("asks again when Apple answered for somebody else", async () => {
    const answer = Promise.withResolvers<"notDeleted">()
    open(
      { state: STATES.upToDate },
      {
        identity: IDENTITIES.apple,
        arrival: "appleOther",
        deleteAccount: () => answer.promise,
      },
    )
    const question = within(await dialog("Supprimer votre compte ?"))
    expect(question.getByRole("alert")).toHaveTextContent(OTHER)
    expect(
      question.getByRole("link", { name: "Continuer avec Apple" }),
    ).toHaveAttribute("href", "#confirm-with-apple")
    await press("Supprimer sans cette étape")
    // Nobody knows by then.
    await waitFor(() => expect(question.queryByRole("alert")).toBeNull())
    answer.resolve("notDeleted")
    expect(await question.findByRole("alert")).toHaveTextContent(stillThere)
  })

  it("says that Apple confirmed, until the student answers", async () => {
    const answer = Promise.withResolvers<"notDeleted">()
    open(
      { state: STATES.upToDate },
      {
        identity: IDENTITIES.apple,
        arrival: "appleConfirmed",
        deleteAccount: () => answer.promise,
      },
    )
    const question = within(await dialog("Supprimer votre compte ?"))
    expect(question.getByRole("status")).toHaveTextContent(CONFIRMED)
    await press("Supprimer mon compte")
    await waitFor(() => expect(question.queryByText(CONFIRMED)).toBeNull())
    answer.resolve("notDeleted")
    expect(await question.findByRole("alert")).toHaveTextContent(stillThere)
    expect(question.queryByText(CONFIRMED)).toBeNull()
  })

  it("says so too when Apple did not confirm", async () => {
    open(
      { state: STATES.upToDate },
      { identity: IDENTITIES.apple, arrival: "appleFailed" },
    )
    const question = within(await dialog("Supprimer votre compte ?"))
    expect(question.getByRole("alert")).toHaveTextContent(stillThere)
  })

  it("removes the data of this browser once the server has deleted", async () => {
    const account = open({ state: STATES.upToDate })
    const end = vi.spyOn(account.session, "end")
    await askToDelete()
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\. Vos données ont été retirées/)
    expect(screen.queryByText(/identifiant Apple/)).toBeNull()
    await gonePage("Compte et synchronisation")
    expect(end).toHaveBeenCalledOnce()
    expect(names(account)).toEqual(["accountDeleted"])
    await press("Terminé")
    expect(reload).toHaveBeenCalledOnce()
  })

  it("ends the session and removes the data when the client could not", async () => {
    const account = open(
      { state: STATES.upToDate },
      {},
      { end: { isCleaned: false } },
    )
    vi.spyOn(account.client, "accountDeleted").mockRejectedValue(
      new Error("blocked"),
    )
    await askToDelete()
    await press("Supprimer mon compte")
    const page = within(await gonePage("Compte et synchronisation"))
    await waitFor(() =>
      expect(page.getByRole("status")).toHaveTextContent(
        "Compte supprimé. Des données sont peut-être encore dans ce navigateur. Réessayez.",
      ),
    )
    expect(page.queryByRole("button", { name: "Terminé" })).toBeNull()
    await press("Réessayer")
    await page.findByText(/^Compte supprimé\. Vos données ont été retirées/)
    await press("Terminé")
    expect(reload).toHaveBeenCalledOnce()
  })

  it("says nothing of it once somebody else is signed in", async () => {
    const answer = Promise.withResolvers<{ apple: "skipped" }>()
    const account = open(
      { state: STATES.upToDate },
      { deleteAccount: () => answer.promise },
    )
    await askToDelete()
    await press("Supprimer mon compte")
    account.leave({ because: "otherAccount" })
    await gonePage("Un autre compte est connecté")
    await act(async () => {
      answer.resolve({ apple: "skipped" })
      await answer.promise
    })
    await gonePage("Un autre compte est connecté")
    expect(names(account)).toEqual([])
  })

  it("cannot be dismissed once it has started", async () => {
    const answer = Promise.withResolvers<{ apple: "skipped" }>()
    open({ state: STATES.upToDate }, { deleteAccount: () => answer.promise })
    const question = await askToDelete()
    const layer = question.closest<HTMLElement>(".MuiModal-root")!
    await press("Supprimer mon compte")
    for (const key of ["{Escape}", "{Tab}{Escape}", "{Tab}{Enter}"]) {
      await userEvent.keyboard(key)
      expect(layer).toContainElement(document.activeElement as HTMLElement)
    }
    // Around the dialog.
    await userEvent.click(layer.querySelector(".MuiBackdrop-root")!)
    expect(question).toBeVisible()
    expect(
      within(question).queryByRole("button", { name: "Fermer" }),
    ).toBeNull()

    answer.resolve({ apple: "skipped" })
    await gonePage("Compte et synchronisation")
  })

  it("passes by Apple, or tells how to finish without it", async () => {
    const deleteAccount = vi.fn(() =>
      Promise.resolve({ apple: "skipped" } as const),
    )
    open(
      { state: STATES.upToDate },
      { identity: IDENTITIES.apple, deleteAccount },
    )
    const question = within(await askToDelete())
    await press("Supprimer mon compte")
    expect(
      await question.findByRole("link", { name: "Continuer avec Apple" }),
    ).toHaveAttribute("href", "#confirm-with-apple")
    // The same key pressed twice does not skip the step.
    expect(document.activeElement).toHaveTextContent(/^Confirmez avec Apple/)
    await userEvent.keyboard("{Enter}")
    expect(deleteAccount).not.toHaveBeenCalled()
    await press("Supprimer sans cette étape")
    expect(await screen.findByText(/ouvrez Réglages/)).toBeVisible()
  })

  it("asks once more after Apple", async () => {
    const deleteAccount = vi.fn(() =>
      Promise.resolve({ apple: "withdrawn" } as const),
    )
    open(
      { state: STATES.upToDate },
      {
        identity: IDENTITIES.apple,
        arrival: "appleConfirmed",
        deleteAccount,
      },
    )
    await dialog("Supprimer votre compte ?")
    expect(deleteAccount).not.toHaveBeenCalled()
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\./)
    expect(screen.queryByText(/ouvrez Réglages/)).toBeNull()
  })
})

describe("a deletion whose answer is lost", () => {
  it.each([
    [
      "says that the account exists when the server still knows it",
      STATES.upToDate,
      "La suppression n’a pas abouti. Votre compte existe toujours. Réessayez.",
    ],
    [
      "claims nothing when the server does not answer",
      STATES.offline,
      "Nous ne savons pas si votre compte a été supprimé. Réessayez.",
    ],
  ])("after a lost answer, %s", async (_, state, text) => {
    const account = open(
      { state },
      { deleteAccount: () => Promise.reject(new Error("offline")) },
    )
    const question = within(await askToDelete())
    await press("Supprimer mon compte")
    expect(await question.findByRole("alert")).toHaveTextContent(text)
    expect(names(account)).toEqual(["syncNow"])
  })

  it("does not take a later refusal for a proof, until the server answers", async () => {
    const account = open(
      { state: STATES.offline },
      {
        deleteAccount: vi
          .fn<() => Promise<"notDeleted">>()
          .mockRejectedValueOnce(new Error("answer lost"))
          .mockResolvedValue("notDeleted"),
      },
    )
    const unknown =
      "Nous ne savons pas si votre compte a été supprimé. Réessayez."
    const title = "Supprimer votre compte ?"
    const tryAgain = async (text: string) => {
      await press("Supprimer mon compte")
      await waitFor(async () =>
        expect(
          within(await dialog(title)).getByRole("alert"),
        ).toHaveTextContent(text),
      )
    }
    const question = await askToDelete()
    await tryAgain(unknown)
    expect(names(account)).toEqual(["syncNow"])
    await tryAgain(unknown)
    expect(names(account)).toEqual(["syncNow", "syncNow"])
    // Closed and opened again, it is not known either.
    await press("Annuler")
    await waitFor(() => expect(question).not.toBeInTheDocument())
    await press("Supprimer mon compte")
    await dialog(title)
    await tryAgain(unknown)

    account.client.show({ state: STATES.upToDate })
    await tryAgain("Votre compte existe toujours.")
    const asked = names(account).length
    await tryAgain("Votre compte existe toujours.")
    expect(names(account)).toHaveLength(asked)
  })

  it("does not take what it knew before for an answer", async () => {
    const account = open(
      { state: STATES.upToDate },
      { deleteAccount: () => Promise.reject(new Error("answer lost")) },
    )
    vi.spyOn(account.client, "syncNow").mockRejectedValue(new Error("offline"))
    const question = within(await askToDelete())
    await press("Supprimer mon compte")
    expect(await question.findByRole("alert")).toHaveTextContent(
      "Nous ne savons pas si votre compte a été supprimé. Réessayez.",
    )
  })

  it("goes on after a lost answer when the account is gone", async () => {
    const account = open(
      { state: STATES.upToDate },
      {
        identity: IDENTITIES.apple,
        arrival: "appleConfirmed",
        deleteAccount: () => Promise.reject(new Error("offline")),
      },
    )
    const end = vi.spyOn(account.session, "end")
    const syncNow = account.client.syncNow
    // Our server says it to the sync, which ends the page.
    vi.spyOn(account.client, "syncNow").mockImplementation(() => {
      account.leave({ because: "deleted" })
      return syncNow()
    })
    await dialog("Supprimer votre compte ?")
    await press("Supprimer mon compte")
    await screen.findByText(/^Compte supprimé\. Vos données ont été retirées/)
    expect(await screen.findByText(/ouvrez Réglages/)).toBeVisible()
    expect(end).toHaveBeenCalledOnce()
  })
})
