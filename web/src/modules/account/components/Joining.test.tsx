import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import examples from "@timecalendar/client-core/examples/repeats.json"
import type {
  DateDifference,
  FieldDifference,
} from "@timecalendar/client-core/sync"
import {
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
  STATES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "@/lib/i18n"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import {
  BASKET,
  hideDate,
  ON_FRIDAY,
} from "@/modules/calendar/testing/weeklySeries"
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
import { NO_REST } from "../testing/fakeAccount"
import { openStoredSeries, openUnsentItems } from "../testing/unsentItems"

/** The box is unticked, in a browser that had a calendar. */
const comesBack = {
  readRest: () => Promise.resolve({ ...NO_REST, comesBack: true }),
}
const BEFORE =
  "Le calendrier qui était dans ce navigateur n’est pas supprimé. Vous le retrouverez après votre déconnexion. Cet ordinateur est à vous ? Pour ajouter ce calendrier à votre compte, déconnectez-vous, puis reconnectez-vous en cochant « Rester connecté »."
/** The width of the screen, which a phone changes when it is turned. */
function watchWidth(width: number) {
  const listeners = new Set<() => void>()
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    get matches() {
      const max = /max-width:\s*([\d.]+)px/.exec(media)
      return max !== null && width <= Number(max[1])
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
    // The old names, which sonner still uses.
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
  }))
  return (next: number) =>
    act(() => {
      width = next
      listeners.forEach((listener) => listener())
    })
}
afterEach(async () => {
  vi.unstubAllGlobals()
  await act(() => i18n.changeLanguage("fr"))
})

const unsaved = { keeps: "nothing" } as const
const NOTHING_HERE = SHEETS.bothEmpty.onDevice

describe("the calendar of this browser, with the box unticked", () => {
  const hint =
    "Si vous ne cochez pas cette case, le calendrier de ce navigateur ne sera pas ajouté à votre compte. Vous le retrouverez après votre déconnexion."

  it("is not added, as the box says while it is unticked", async () => {
    const close = await openUnsentItems()
    open()
    const sheet = within(await openSheet())
    const box = sheet.getByRole("checkbox", { name: /^Rester connecté/ })
    expect(box).toHaveAccessibleDescription(hint)
    await userEvent.click(box)
    expect(sheet.queryByText(hint)).toBeNull()
    expect(box).not.toHaveAccessibleDescription()
    await userEvent.click(box)
    expect(sheet.getByText(hint)).toBeVisible()
    await close()
  })

  it("is not mentioned in a browser that holds nothing", async () => {
    open()
    const sheet = within(await openSheet())
    expect(sheet.queryByText(hint)).toBeNull()
  })

  it("is not promised by a browser that keeps nothing", async () => {
    const close = await openUnsentItems()
    useWorkspaceStore.setState({ storage: "blocked" })
    open()
    const sheet = within(await openSheet())
    expect(sheet.queryByText(hint)).toBeNull()
    await close()
  })

  it("is not mentioned in a browser that has it in an account", async () => {
    const close = await openUnsentItems()
    open(
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "otherAccount" },
      },
      { arrival: "signedIn" },
    )
    const sheet = within(await dialog("Compte et synchronisation"))
    await sheet.findByRole("link", { name: "Continuer avec Google" })
    expect(sheet.queryByText(hint)).toBeNull()
    await close()
  })

  it("is found again after the sign-out, as the empty sheet says", async () => {
    open(
      {
        state: { ...STATES.joining, ...unsaved },
        joinStep: { step: "ask", sheet: SHEETS.bothEmpty },
      },
      { arrival: "signedIn", ...comesBack },
    )
    const sheet = within(await dialog("Ce compte est vide"))
    expect(await sheet.findByText(BEFORE)).toBeVisible()
  })

  it("is found again after the sign-out, as the end and the account say", async () => {
    const account = open(
      {
        state: { ...STATES.joining, ...unsaved },
        joinStep: {
          step: "done",
          result: { contents: SHEETS.full.inAccount, differences: [] },
        },
      },
      { arrival: "signedIn", ...comesBack },
    )
    await screen.findByText(BEFORE)
    account.client.show({ state: { ...STATES.upToDate, ...unsaved } })
    await press("Terminé")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await within(await openSheet()).findByText(BEFORE)).toBeVisible()
  })

  it.each([
    ["it held nothing", unsaved, {}],
    ["the box is ticked", {}, comesBack],
    ["it blocks the storage", { keeps: "blocked" }, comesBack],
  ] as const)("is not mentioned when %s", async (_, keeps, session) => {
    const readRest = vi.fn(
      "readRest" in session ? session.readRest : () => Promise.resolve(NO_REST),
    )
    open({ state: { ...STATES.upToDate, ...keeps } }, { readRest })
    const sheet = within(await openSheet())
    if (keeps === unsaved)
      await waitFor(() => expect(readRest).toHaveBeenCalled())
    await readRest.mock.results[0]?.value
    expect(sheet.queryByText(BEFORE)).toBeNull()
  })
})

describe("signing in", () => {
  it("leads to the sign-in page with links, the box unticked", async () => {
    open()
    const sheet = within(await openSheet())
    const links = sheet
      .getAllByRole("link", { name: /^Continuer avec/ })
      .map((link) => link.getAttribute("href"))
    expect(links).toEqual(["#google-leave", "#apple-leave", "#email-leave"])

    const box = sheet.getByRole("checkbox", { name: /^Rester connecté/ })
    expect(box).not.toBeChecked()
    while (document.activeElement !== box) await userEvent.tab()
    await userEvent.keyboard(" ")
    expect(
      sheet.getByRole("link", { name: "Continuer avec Google" }),
    ).toHaveAttribute("href", "#google-stay")

    await leaveWithEscape("Compte et synchronisation")
    expect(await menuItem()).toHaveFocus()
  })

  it.each([
    ["signing in", {}, {}],
    [
      "a sign-in of somebody else",
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "otherAccount" },
      },
      { arrival: "signedIn" },
    ],
  ] as const)(
    "keeps the tick when the phone is turned, and only then: %s",
    async (_, scene, session) => {
      const turnTo = watchWidth(390)
      open(scene, session)
      if (!("arrival" in session)) await openSheet()
      const box = () => screen.findByRole("checkbox", { name: /^Rester/ })
      await userEvent.click(await box())
      const google = () =>
        screen
          .getByRole("link", { name: "Continuer avec Google" })
          .getAttribute("href")
      for (const width of [844, 390]) {
        turnTo(width)
        // A dialog on its side, and a sheet with its handle upright.
        await waitFor(() =>
          expect(screen.queryAllByTestId("sheet-handle")).toHaveLength(
            width === 390 ? 1 : 0,
          ),
        )
        expect(await box()).toBeChecked()
        expect(google()).toBe("#google-stay")
      }
      expect(localStorage).toHaveLength(0)
      expect(sessionStorage).toHaveLength(0)

      await leaveWithEscape("Compte et synchronisation")
      await openSheet()
      expect(await box()).not.toBeChecked()
      expect(google()).toBe("#google-leave")
    },
  )

  it("says that a sign-in did not finish, until the sheet is closed", async () => {
    open({}, { arrival: "signInFailed" })
    const sheet = await dialog("Compte et synchronisation")
    expect(sheet).toHaveTextContent("La connexion n’a pas abouti.")
    await leaveWithEscape("Compte et synchronisation")
    expect(await openSheet()).not.toHaveTextContent("n’a pas abouti")
  })
})

const arriving = (
  joinStep: StandInScene["joinStep"],
  differences: readonly FieldDifference[] = DIFFERENCES,
) =>
  open(
    {
      state: STATES.joining,
      joinStep,
      joinResult: { contents: SHEETS.full.inAccount, differences },
    },
    { arrival: "signedIn" },
  )

describe("the end of joining", () => {
  const EMPTY =
    "Votre compte est vide pour le moment. Ce que vous ajouterez ici y sera enregistré."
  const UNSAVED =
    "Les données de votre compte sont affichées sur cette page. Elles ne sont pas gardées sur cet ordinateur."
  const { inAccount } = SHEETS.full

  it.each([
    ["the box unticked", unsaved, inAccount, UNSAVED],
    ["a browser that blocks", { keeps: "blocked" }, inAccount, UNSAVED],
    ["an empty account", {}, NOTHING_HERE, EMPTY],
    ["both", unsaved, NOTHING_HERE, EMPTY],
    [
      "one mark",
      {},
      { ...NOTHING_HERE, classMarks: 1 },
      "1 événement marqué ou masqué",
    ],
  ] as const)("says what is true with %s", async (_, keeps, contents, text) => {
    open(
      {
        state: { ...STATES.joining, ...keeps },
        joinStep: { step: "done", result: { contents, differences: [] } },
      },
      { arrival: "signedIn" },
    )
    expect(await screen.findByText(text)).toBeVisible()
    const usual = "Vos calendriers et vos modifications sont sur cet appareil."
    expect(screen.queryAllByText(usual)).toHaveLength(
      contents === NOTHING_HERE || "keeps" in keeps ? 0 : 1,
    )
  })
})

describe("joining", () => {
  it("adds the data, then shows what was not kept", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    const question = await dialog(
      "Ajouter les données de ce navigateur à votre compte ?",
    )
    expect(question).toHaveTextContent(
      "Dans ce navigateur : L3 Info · 4 événements personnels, 7 tâches",
    )
    await press("Ajouter")
    // The button is gone with the question: the result is read out instead.
    const result = await screen.findByRole("status")
    expect(result).toHaveFocus()
    expect(result).toHaveTextContent("L3 Info, Anglais B2")
    expect(result).toHaveTextContent("Vos calendriers et vos modifications")
    // It can be another person than the one who has just typed a password.
    expect(result).toHaveTextContent(IDENTITIES.google.address!)
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(values).toHaveTextContent("Algèbre linéaire · Nom")
    expect(values).toHaveTextContent("Maths")
    // A colour is a dot with a name. Its code means nothing to a student.
    expect(within(values).getAllByRole("img")).toHaveLength(2)
    expect(values).not.toHaveTextContent("#")
    await leaveWithEscape("Comparer")
    expect(screen.getByRole("button", { name: "Comparer" })).toHaveFocus()
    expect(account.client.calls).toEqual([
      ["beginJoin", IDENTITIES.google],
      ["answerJoin", "add"],
    ])
  })

  it("gives the focus to the calendar once the student has read the end", async () => {
    arriving({ step: "ask", sheet: SHEETS.full }, [])
    await press("Ajouter")
    await press("Terminé")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus())
  })

  it("starts again with an account that has data by now", async () => {
    const account = open({
      state: STATES.notStarted,
      joinStep: { step: "ask", sheet: SHEETS.full },
      joinResult: { contents: SHEETS.full.inAccount, differences: [] },
    })
    const sheet = await openSheet()
    expect(
      within(sheet).getByRole("heading", {
        name: "Votre compte n’a plus vos données",
      }),
    ).toBeVisible()
    expect(sheet).toHaveTextContent(
      "Elles sont toujours ici. Reprenez la synchronisation pour les remettre dans votre compte.",
    )
    expect(
      within(sheet).queryByRole("button", { name: "Utiliser ce compte" }),
    ).toBeNull()
    await press("Reprendre la synchronisation")
    account.client.show({ state: STATES.joining })
    expect(await dialog(/^Ajouter les données/)).toHaveTextContent(
      "L3 Info, Anglais B2",
    )
    await press("Ajouter")
    await screen.findByText(/^Vos calendriers et vos modifications/)
    expect(names(account)).toEqual(["beginJoin", "answerJoin"])
  })

  it("leaves the words of a student as they are written", async () => {
    const [subject] = DIFFERENCES
    arriving({ step: "ask", sheet: SHEETS.full }, [
      { ...subject!, field: "note", onDevice: "yes", inAccount: "no" },
      { ...subject!, field: "exam", onDevice: "yes", inAccount: "no" },
    ])
    await press("Ajouter")
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(within(values).getByText("yes")).toBeVisible()
    expect(within(values).getByText("no")).toBeVisible()
    expect(within(values).getByText("Oui")).toBeVisible()
    expect(within(values).getByText("Non")).toBeVisible()
  })

  const RULE: FieldDifference = {
    ...DIFFERENCES[0]!,
    kind: "personalEvent",
    name: "Badminton",
    field: "repeat",
    onDevice: { pattern: "laterPattern" },
    inAccount: null,
  }
  const PART: FieldDifference = {
    ...RULE,
    field: "partOf",
    onDevice: null,
    inAccount: { event: "3f0a", day: "2026-10-27" },
  }
  const HIDDEN: FieldDifference = {
    ...RULE,
    kind: "dateMark",
    record: "mark",
    field: "hidden",
    onDevice: true,
    inAccount: false,
    date: {
      startsAt: null,
      question: "removed",
      onDevice: "removed",
      inAccount: "shown",
    },
  }

  it.each([
    ["the rule", [RULE], "1 élément était différent."],
    ["the series it comes from", [PART], "1 élément était différent."],
    ["a hidden date", [HIDDEN], "1 élément était différent."],
    [
      "one of them and a subject",
      [HIDDEN, ...DIFFERENCES],
      "3 éléments étaient différents.",
    ],
  ])("names no colour when it is %s that differs", async (_, all, text) => {
    arriving({ step: "ask", sheet: SHEETS.full }, all)
    await press("Ajouter")
    const result = await screen.findByRole("status")
    expect(result).toHaveTextContent(
      `${text} Les valeurs de votre compte ont été gardées.`,
    )
    expect(result).not.toHaveTextContent("une couleur")
  })

  it("names a date whose event is not there", async () => {
    arriving({ step: "ask", sheet: SHEETS.full }, [{ ...HIDDEN, name: null }])
    await press("Ajouter")
    await press("Comparer")
    expect(await dialog("Comparer")).toHaveTextContent(
      "Date d’un événement · Date supprimée",
    )
  })

  const startsAt = "2026-11-05T17:30:00.000Z"
  it.each<[DateDifference, string]>([
    [
      {
        startsAt,
        question: "removed",
        onDevice: "removed",
        inAccount: "shown",
      },
      "Date supprimée : jeu. 5 nov. 2026Dans ce navigateurOuiDans votre compteNon",
    ],
    [
      {
        startsAt,
        question: "changed",
        onDevice: "shown",
        inAccount: "changed",
      },
      "Date modifiée : jeu. 5 nov. 2026Dans ce navigateurNonDans votre compteOui",
    ],
    [
      { startsAt, question: null, onDevice: "changed", inAccount: "removed" },
      "Date : jeu. 5 nov. 2026Dans ce navigateurModifiéeDans votre compteSupprimée",
    ],
    [
      {
        startsAt: null,
        question: null,
        onDevice: "removed",
        inAccount: "changed",
      },
      "DateDans ce navigateurSuppriméeDans votre compteModifiée",
    ],
    [
      // Each side has an event of its own for it.
      {
        startsAt,
        question: "changed",
        onDevice: "changed",
        inAccount: "changed",
      },
      "Date modifiée : jeu. 5 nov. 2026Dans votre compte, une date de cet événement peut être en trop ou manquer. Vérifiez votre calendrier.",
    ],
  ])("says what each side did of a date: %j", async (date, line) => {
    // What this browser holds by then is another thing: the account is in it.
    const close = await openStoredSeries({
      rows: [{ ...BASKET, title: "Handball" }, ON_FRIDAY],
      marks: [hideDate("2026-10-22")],
    })
    const mark = {
      ...HIDDEN,
      name: "Basket",
      record: getDerivedId("dateMark", BASKET.id, "2026-10-22"),
      date,
    }
    arriving({ step: "ask", sheet: SHEETS.full }, [mark])
    await press("Ajouter")
    await press("Comparer")
    const sheet = within(await dialog("Comparer"))
    expect(sheet.getByRole("listitem").textContent).toBe(`Basket · ${line}`)
    await close()
  })

  it("says that dates can differ when the rule does not", async () => {
    // Another part has the rule that differs.
    const rule = { ...RULE, record: "other" }
    arriving({ step: "ask", sheet: SHEETS.full }, [rule, PART])
    await press("Ajouter")
    await press("Comparer")
    const lines = within(await dialog("Comparer")).getAllByRole("listitem")
    expect(lines.map(({ textContent }) => textContent)).toEqual([
      expect.stringMatching(/^Badminton · RépétitionDans ce navigateur/),
      "Badminton · RépétitionDans votre compte, une date de cet événement peut être en trop ou manquer. Vérifiez votre calendrier.",
    ])
  })

  it.each<[string, object, FieldDifference[], RegExp]>([
    [
      "shows two rules that a student can tell apart",
      { unit: "month" },
      [PART],
      /Tous les jeudis.*Tous les mois, le 15$/,
    ],
    [
      "says that dates can differ when both rules read the same",
      { shift: 1 },
      [PART],
      /RépétitionDans votre compte, une date .* en trop ou manquer/,
    ],
    [
      "says it too when the series it comes from is the same",
      { shift: 1 },
      [],
      /RépétitionDans votre compte, une date .* en trop ou manquer/,
    ],
  ])("%s", async (_, change, more, text) => {
    const { rule } = examples
    const both = { onDevice: rule, inAccount: { ...rule, ...change } }
    const all = [{ ...RULE, ...both }, ...more]
    arriving({ step: "ask", sheet: SHEETS.full }, all)
    await press("Ajouter")
    await press("Comparer")
    const sheet = within(await dialog("Comparer"))
    expect(sheet.getByRole("listitem")).toHaveTextContent(text)
  })

  it("says once what it has no words for, and shows no code", async () => {
    const other = { ...PART, field: "ofALaterVersion" }
    const another = { ...PART, field: "ofALaterVersionToo" }
    arriving({ step: "ask", sheet: SHEETS.full }, [other, another])
    await press("Ajouter")
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(within(values).getByRole("listitem")).toHaveTextContent(
      /^Badminton · Autre informationDifférent$/,
    )
  })

  it("has the words of a rule", async () => {
    const onDevice = { ...examples.rule, until: "2026-12-17" }
    const inAccount = { ...examples.rule, unit: "month" }
    const rule = { ...RULE, onDevice, inAccount }
    arriving({ step: "ask", sheet: SHEETS.full }, [rule])
    await press("Ajouter")
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(within(values).getByRole("listitem")).toHaveTextContent(
      "Badminton · RépétitionDans ce navigateurTous les jeudis, jusqu’au 17 décembre 2026Dans votre compteTous les mois, le 15",
    )
  })

  it.each([
    {
      language: "fr",
      said: "2 éléments sont différents ici. Votre compte garde ses valeurs.",
      compare: "Comparer",
      rule: "Badminton · RépétitionDans ce navigateurRépétition non prise en charge par cette versionDans votre compteAucun",
      date: "Date d’un événement · Date suppriméeDans ce navigateurOuiDans votre compteNon",
    },
    {
      language: "en",
      said: "2 items are different here. Your account keeps its values.",
      compare: "Compare",
      rule: "Badminton · RepeatIn this browserThis version does not support this repeatIn your accountNone",
      date: "Date of an event · Deleted dateIn this browserYesIn your accountNo",
    },
  ])(
    "has the same words before the answer, and one line for a rule and its part ($language)",
    async ({ language, said, compare, rule, date }) => {
      await act(() => i18n.changeLanguage(language))
      const notKept = [RULE, PART, { ...HIDDEN, name: null }]
      arriving({ step: "ask", sheet: { ...SHEETS.full, notKept } })
      expect(await screen.findByText(said)).toBeVisible()
      await press(compare)
      const lines = within(await dialog(compare)).getAllByRole("listitem")
      expect(lines.map((line) => line.textContent)).toEqual([rule, date])
    },
  )

  it.each([
    [{ classMarks: 2 }, "2 événements marqués ou masqués"],
    [{ subjects: 1, classMarks: 1 }, "1 matière"],
  ])("says what is here when it is only %o", async (only, text) => {
    const onDevice = { ...SHEETS.bothEmpty.onDevice, ...only }
    arriving({ step: "ask", sheet: { ...SHEETS.full, onDevice } })
    expect(await dialog(/^Ajouter les données/)).toHaveTextContent(
      `Dans ce navigateur : ${text}`,
    )
  })

  it("forgets the question once somebody else is signed in", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    await dialog(/^Ajouter les données/)
    account.leave({ because: "otherAccount" })
    const page = await gonePage("Un autre compte est connecté")
    expect(page).not.toHaveTextContent("L3 Info")
    expect(page).not.toHaveTextContent(IDENTITIES.google.address!)
    expect(names(account)).toEqual(["beginJoin"])
  })

  it("asks what each button does before it is pressed", async () => {
    const account = arriving({ step: "ask", sheet: SHEETS.full })
    expect(
      await screen.findByRole("button", { name: "Ne pas ajouter" }),
    ).toHaveAccessibleDescription(
      "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées.",
    )
    await press("Ne pas ajouter")
    await screen.findByText(/^Vos calendriers et vos modifications sont/)
    expect(account.client.calls.at(-1)).toEqual(["answerJoin", "doNotAdd"])
  })

  it.each(["button", "Escape"])(
    "changes nothing and signs out when it is cancelled with %s",
    async (how) => {
      const account = arriving({ step: "ask", sheet: SHEETS.full })
      await dialog(/^Ajouter les données/)
      if (how === "button") await press("Annuler")
      else await userEvent.keyboard("{Escape}")
      await gonePage("Vous êtes déconnecté.")
      expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
    },
  )

  it("does not promise a sign-out to a student who had the account here", async () => {
    const account = open({
      state: STATES.notStarted,
      joinStep: {
        step: "ask",
        sheet: { ...SHEETS.full, account: "notStarted" },
      },
    })
    await openSheet()
    await press("Reprendre la synchronisation")
    account.client.show({ state: STATES.joining })
    expect(
      await screen.findByRole("button", { name: "Annuler" }),
    ).toHaveAccessibleDescription("Rien ne change.")
    // They know that they had an account: our server lost it.
    const question = await dialog(/^Ajouter les données/)
    expect(question).toHaveTextContent(
      "Votre compte n’a plus vos données. Ajoutez-les pour les y remettre.",
    )
    expect(question).not.toHaveTextContent("Vous en aviez déjà un")
  })

  it.each([
    ["offline", "Hors ligne. Rien n’a changé. Réessayez une fois en ligne."],
    ["noSpace", "Le stockage de ce navigateur est plein. Rien n’a changé."],
    ["unavailable", "La connexion est indisponible pour le moment."],
    ["newAccountsPaused", "La création de comptes est en pause."],
  ] as const)(
    "says what happened when it fails with %s, and tries again",
    async (reason, text) => {
      const account = arriving({ step: "failed", reason })
      expect(await screen.findByRole("alert")).toHaveTextContent(text)
      expect(
        screen.getByText(new RegExp(IDENTITIES.google.address!)),
      ).toBeVisible()
      await press("Réessayer")
      expect(names(account)).toEqual(["beginJoin", "beginJoin"])
    },
  )

  it("says that the browser is full only when it is", async () => {
    open(
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "noSpace" },
      },
      { arrival: "signedIn", isFull: () => false },
    )
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La connexion n’a pas abouti.",
    )
  })

  it("ends without a word on a page that was only loaded again", async () => {
    const account = open(
      {
        state: STATES.signedOut,
        joinStep: {
          step: "done",
          result: { contents: SHEETS.full.inAccount, differences: [] },
        },
      },
      { arrival: "back" },
    )
    await waitFor(() => expect(names(account)).toEqual(["beginJoin"]))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("erases nothing and ends no session when somebody else signed in", async () => {
    const end = vi.fn(() => Promise.resolve())
    const account = open(
      {
        state: STATES.joining,
        joinStep: { step: "failed", reason: "otherAccount" },
      },
      { arrival: "signedIn", end },
    )
    const sheet = await dialog("Compte et synchronisation")
    await waitFor(() =>
      expect(sheet).toHaveTextContent("La connexion n’a pas abouti."),
    )
    await leaveWithEscape("Compte et synchronisation")
    expect(names(account)).toEqual(["beginJoin"])
    expect(end).not.toHaveBeenCalled()
  })
})

describe("trying another sign-in", () => {
  const CHOICE = "#choice"
  const paused = { step: "failed", reason: "newAccountsPaused" } as const
  const empty = { step: "ask", sheet: SHEETS.bothEmpty } as const
  const arrive = (
    joinStep: StandInScene["joinStep"],
    page: Parameters<typeof open>[2] = {},
  ) => open({ state: STATES.joining, joinStep }, { arrival: "signedIn" }, page)

  it.each([
    ["an empty account", empty],
    ["new accounts paused", paused],
  ])("signs out, then loads the choice, from %s", async (_, joinStep) => {
    const account = arrive(joinStep)
    const end = vi.spyOn(account.session, "end")
    await press("Essayer une autre connexion")
    await waitFor(() => expect(reload.mock.calls).toEqual([[CHOICE]]))
    // The sign-out was over by then.
    expect(account.session.left.get()).toMatchObject({ isCleaned: true })
    expect(end).toHaveBeenCalledOnce()
    expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
    // Nothing to press on the way.
    for (const button of screen.getAllByRole("button"))
      expect(button).toBeDisabled()
  })

  it.each([
    ["the data is still here", {}],
    ["our server did not hear", { isRemovedHere: true }],
  ])("stays while %s, then does the same", async (_, more) => {
    arrive(empty, { end: { isCleaned: false, ...more } })
    await press("Essayer une autre connexion")
    await gonePage("La déconnexion n’est pas terminée")
    expect(reload).not.toHaveBeenCalled()
    await press("Réessayer")
    await waitFor(() => expect(reload.mock.calls).toEqual([[CHOICE]]))
  })

  it("lets the student stop there", async () => {
    arrive(empty, { end: { isCleaned: false, isRemovedHere: true } })
    await press("Essayer une autre connexion")
    await gonePage("La déconnexion n’est pas terminée")
    await press("Terminé")
    expect(reload.mock.calls).toEqual([[]])
  })

  it("shows the page of somebody else who signed in meanwhile", async () => {
    arrive(empty, { end: { because: "otherAccount" } })
    await press("Essayer une autre connexion")
    await gonePage("Un autre compte est connecté")
    expect(reload).not.toHaveBeenCalled()
  })

  it("says goodbye after a later sign-out of an account that stayed", async () => {
    const account = arrive(empty)
    // Another tab joined it first: nothing is signed out.
    vi.spyOn(account.session, "end").mockResolvedValue()
    await press("Essayer une autre connexion")
    await waitFor(() => expect(names(account)).toContain("cancelJoin"))
    await screen.findByRole("dialog")
    account.leave()
    await gonePage("Vous êtes déconnecté.")
    expect(reload).not.toHaveBeenCalled()
  })

  it("opens the sheet on the ways to sign in", async () => {
    const account = open({}, { arrival: "choose" })
    const sheet = within(await dialog("Compte et synchronisation"))
    expect(
      sheet.getAllByRole("link", { name: /^Continuer avec/ }),
    ).toHaveLength(3)
    expect(sheet.queryByRole("alert")).toBeNull()
    expect(names(account)).toEqual([])
  })
})

describe("values that differed, at the end of joining", () => {
  const exam = { onDevice: true, inAccount: false, field: "exam" }
  it.each([
    [
      "names, colours and notes",
      DIFFERENCES,
      "2 matières avaient un nom, une couleur ou une note différents.",
    ],
    [
      "an exam choice",
      [{ ...DIFFERENCES[0]!, ...exam }],
      "1 élément était différent. Les valeurs de votre compte ont été gardées.",
    ],
  ])("says what is true of %s", async (_, differences, text) => {
    const result = { contents: SHEETS.full.inAccount, differences }
    arriving({ step: "done", result })
    await screen.findByText(text, { exact: false })
  })
})

describe("an older copy set aside in this browser", () => {
  it("is erased by [Do not add], which says so first", async () => {
    arriving({ step: "ask", sheet: SHEETS.replacesCopy })
    expect(
      await screen.findByRole("button", { name: "Ne pas ajouter" }),
    ).toHaveAccessibleDescription(
      "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées. Elles y remplacent vos données d’avant le 12 mars, qui seront effacées tout de suite.",
    )
  })

  /** Values differ, and something else is here only. */
  const both = { ...SHEETS.replacesCopy, notKept: DIFFERENCES }
  const onlyValues = { ...both, added: NOTHING_HERE }
  const ERASED = "Les valeurs différentes de ce navigateur sont effacées."
  const REPLACES =
    "Ces données sont mises de côté dans ce navigateur pendant 30 jours, puis effacées. Elles y remplacent vos données d’avant le 12 mars, qui seront effacées tout de suite."
  const TITLE = "Votre compte a d’autres valeurs"
  const button = (name: string) => screen.getByRole("button", { name })

  it("says which values no copy will hold, when something is added too", async () => {
    arriving({ step: "ask", sheet: both })
    const question = await dialog(/^Ajouter les données/)
    expect(question).toHaveTextContent(
      "2 matières ont un nom, une couleur ou une note différents ici. Votre compte garde les siens.",
    )
    expect(button("Ajouter")).toHaveAccessibleDescription(ERASED)
    expect(button("Ne pas ajouter")).toHaveAccessibleDescription(REPLACES)
    expect(question).not.toHaveTextContent("Rien n’est supprimé.")
  })

  it("has other words when only values differ", async () => {
    arriving({ step: "ask", sheet: onlyValues })
    const question = await dialog(TITLE)
    expect(button("Continuer")).toHaveAccessibleDescription(ERASED)
    expect(button("Mettre de côté")).toHaveAccessibleDescription(REPLACES)
    expect(button("Annuler")).toBeVisible()
    expect(question).not.toHaveTextContent(/ajouter/i)
  })

  it("says first that the data comes from another account", async () => {
    const sheet = { ...onlyValues, isFromOtherAccount: true }
    arriving({ step: "ask", sheet })
    await dialog("Ces données viennent d’un autre compte")
    expect(button("Continuer")).toBeVisible()
  })

  it.each([
    [
      "two fields of one subject",
      [DIFFERENCES[0]!, { ...DIFFERENCES[0]!, field: "note" }],
      "1 matière a un nom,",
    ],
    [
      "a subject and an event",
      [
        DIFFERENCES[0]!,
        { ...DIFFERENCES[1]!, kind: "personalEvent", field: "title" },
      ],
      "2 éléments sont différents ici. Votre compte garde ses valeurs.",
    ],
    [
      "a subject whose exam choice differs",
      [{ ...DIFFERENCES[0]!, field: "exam", onDevice: true, inAccount: false }],
      "1 élément est différent ici. Votre compte garde ses valeurs.",
    ],
  ] as const)("counts items, not fields: %s", async (_, notKept, text) => {
    arriving({ step: "ask", sheet: { ...onlyValues, notKept } })
    expect(await dialog(TITLE)).toHaveTextContent(text)
  })

  it("never offers an account as empty while values would be lost", async () => {
    const sheet = { ...SHEETS.bothEmpty, notKept: DIFFERENCES }
    arriving({ step: "ask", sheet })
    expect(await dialog(TITLE)).toHaveTextContent("2 matières ont un nom")
    expect(
      screen.queryByRole("button", { name: "Utiliser ce compte" }),
    ).toBeNull()
  })

  it("compares the values, then comes back to the question", async () => {
    const account = arriving({ step: "ask", sheet: onlyValues })
    await press("Comparer")
    const values = await dialog("Comparer")
    expect(values).toHaveTextContent("Algèbre linéaire · Nom")
    expect(values).toHaveTextContent("Maths")
    await leaveWithEscape("Comparer")
    expect(await dialog(TITLE)).toBeVisible()
    expect(button("Comparer")).toHaveFocus()
    expect(names(account)).toEqual(["beginJoin"])
  })

  it.each([
    ["Continuer", "add"],
    ["Mettre de côté", "doNotAdd"],
  ])("answers with [%s]", async (name, choice) => {
    const account = arriving({ step: "ask", sheet: onlyValues }, [])
    await press(name)
    await screen.findByText(/^Vos calendriers et vos modifications sont/)
    expect(account.client.calls.at(-1)).toEqual(["answerJoin", choice])
  })

  it("changes nothing with [Cancel]", async () => {
    const account = arriving({ step: "ask", sheet: onlyValues })
    await press("Annuler")
    await gonePage("Vous êtes déconnecté.")
    expect(names(account)).toEqual(["beginJoin", "cancelJoin"])
  })

  it("asks again with the values of now when one changed", async () => {
    const [subject] = DIFFERENCES
    const account = arriving({ step: "ask", sheet: onlyValues })
    vi.spyOn(account.client, "answerJoin").mockResolvedValueOnce({
      step: "ask",
      sheet: {
        ...onlyValues,
        notKept: [{ ...subject!, onDevice: "Algèbre 2" }],
      },
    })
    await press("Continuer")
    expect(await screen.findByText(/^1 matière a un nom/)).toBeVisible()
    await press("Comparer")
    expect(await dialog("Comparer")).toHaveTextContent("Algèbre 2")
  })

  it("sets nothing aside on a page that keeps nothing", async () => {
    const account = open({
      state: { ...STATES.notStarted, ...unsaved },
      joinStep: { step: "ask", sheet: onlyValues },
    })
    await openSheet()
    await press("Reprendre la synchronisation")
    account.client.show({ state: { ...STATES.joining, ...unsaved } })
    const question = await dialog(TITLE)
    expect(button("Ne pas ajouter")).toHaveAccessibleDescription(
      "Rien n’est gardé dans ce navigateur : ces données seront effacées.",
    )
    expect(question).not.toHaveTextContent(/de côté/)
  })
})
