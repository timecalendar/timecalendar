import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { router } from "expo-router"

import {
  type RefreshProblem,
  type UserCalendar,
} from "@/features/calendar-sources/data"
import { saveRefreshProblems } from "@/features/calendar-sources/data/user-calendars/refresh-problems"
import i18n from "@/i18n"

import { HomeStoppedCalendars } from "./home-line"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

const calendar = (
  id: string,
  changed: Partial<UserCalendar> = {},
): UserCalendar => ({
  id,
  token: `token-${id}`,
  name: `Name ${id}`,
  schoolName: `School ${id}`,
  schoolId: `school-${id}`,
  lastUpdatedAt: new Date(2026, 11, 15, 8),
  createdAt: new Date(2026, 8, 1),
  visible: true,
  ...changed,
})

const dead: RefreshProblem = {
  state: "link_dead",
  since: new Date(2026, 11, 8, 12).toISOString(),
  isEmpty: false,
  needsNewLink: true,
}

const show = (...calendars: UserCalendar[]) =>
  render(<HomeStoppedCalendars calendars={calendars} />)

const stop = (problems: Record<string, RefreshProblem>) =>
  act(async () => saveRefreshProblems(new Map(Object.entries(problems))))

beforeEach(async () => {
  jest.clearAllMocks()
  jest.useFakeTimers({ now: new Date(2026, 11, 15, 12) })
  await stop({})
})
afterEach(() => jest.useRealTimers())

const line = () => screen.queryByTestId("home-stopped-calendars")
const press = (what: "view" | "close") =>
  fireEvent.press(screen.getByTestId(`home-stopped-calendars-${what}`))

describe("what Home says of the calendars that are no longer refreshed", () => {
  it("is nothing while they all are", async () => {
    await show(calendar("a"))
    expect(line()).toBeNull()
  })

  it.each([
    [
      dead,
      "Le lien de « Name a » ne fonctionne plus depuis le 8 décembre. Il vous faut un nouveau lien.",
    ],
    [
      { ...dead, isEmpty: true },
      "Nous ne trouvons plus aucun cours dans « Name a » depuis le 8 décembre.",
    ],
    [
      { ...dead, state: "school_silent", needsNewLink: false } as const,
      "« Name a » n’est plus mis à jour : votre école ne répond plus depuis le 8 décembre.",
    ],
  ])("is one sentence for one calendar", async (problem, sentence) => {
    await i18n.changeLanguage("fr")
    await stop({ a: problem })
    await show(calendar("a"))
    expect(screen.getByText(sentence)).toBeTruthy()
    await act(() => i18n.changeLanguage("en"))
  })

  it("names the calendar that works beside an old one", async () => {
    await stop({ a: dead })
    await show(
      calendar("a", { schoolId: "same" }),
      calendar("b", { schoolId: "same" }),
    )
    expect(
      screen.getByText(
        "“Name a” has not been updated since 8 December, but “Name b” works.",
      ),
    ).toBeTruthy()
  })

  it("opens the page of the calendar, and does not say it again", async () => {
    await stop({ a: dead })
    await show(calendar("a"))
    await press("view")
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/user-calendars/[id]",
      params: { id: "a" },
    })
    expect(line()).toBeNull()
    await stop({ a: { ...dead, since: new Date(2026, 11, 9).toISOString() } })
    expect(line()).toBeNull()
  })

  it("counts several, and opens the list", async () => {
    await stop({ a: dead, c: dead })
    await show(calendar("a"), calendar("b"), calendar("c"))
    expect(screen.getByText("2 calendars are no longer updated.")).toBeTruthy()
    await press("view")
    expect(router.push).toHaveBeenCalledWith("/user-calendars")
    expect(line()).toBeNull()
  })

  it("goes away when the student closes it", async () => {
    await stop({ a: dead })
    await show(calendar("a"))
    await press("close")
    expect(line()).toBeNull()
    expect(router.push).not.toHaveBeenCalled()
  })

  it("leaves out a hidden calendar, and one that the server no longer has", async () => {
    await stop({ a: dead, b: dead })
    await show(
      calendar("a", { visible: false }),
      calendar("b", { unavailableSince: new Date("2026-12-14T08:00:00.000Z") }),
    )
    expect(line()).toBeNull()
  })
})
