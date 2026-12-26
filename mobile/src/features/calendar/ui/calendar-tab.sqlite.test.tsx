/** @jest-environment ./jest/node-environment.js */
import { act, fireEvent, screen } from "@testing-library/react-native"
import type { SyncOperation } from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { renderRouter } from "expo-router/testing-library"
import path from "node:path"
import { type ComponentType, Profiler, useEffect, useLayoutEffect } from "react"
import { AppState, Text, View } from "react-native"

import { resetBackendDatabase, writeSyncOperations } from "@/db"
import {
  touchesOfApp,
  useCalendarClock,
  useCalendarWindow,
  usePagePresenter,
} from "@/features/calendar/data"
import { epochDayOfInstant } from "@/features/calendar/data/epoch-day"
import {
  pageIndexOfDay,
  type PageSpace,
} from "@/features/calendar/data/page-index"
import { create as createEvent } from "@/features/personal-events/data/repository"
import {
  setTimezonePreference,
  useDisplayZone,
} from "@/features/settings/prefs"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

// The tab of Calendar with the real bar, router and database: what is on screen in each
// draw, whatever opens it. The bar is played as the native code of both systems does it.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

/** The real file of the app, which no feature may import. */
const readFile = (file: string) =>
  jest.requireActual<{ default: ComponentType }>(
    path.join(__dirname, "../../..", file),
  ).default

const WEEK: PageSpace = { mode: "week", firstWeekday: 1 }

/** The page of today, each time Calendar computed it again. */
let draws: string[] = []
/** What our code showed of Calendar once it was open, one after the other. */
let seen: string[] = []

function Calendar() {
  const zone = useDisplayZone()
  const now = useCalendarClock()
  const page = pageIndexOfDay(WEEK, epochDayOfInstant(now, zone))
  const { store, snapshot } = useCalendarWindow({
    displayZone: zone,
    firstWeekday: 1,
  })
  const present = usePagePresenter({
    snapshot,
    space: WEEK,
    locale: "fr",
    displayZone: zone,
    showWeekends: true,
  })
  useEffect(() => store.ensure(WEEK, page), [store, page])
  const { status, columns } = present(page)
  const tiles = columns.flatMap((column) =>
    column.tiles.map((tile) => `${column.key} ${tile.timeLabel} ${tile.title}`),
  )
  const text = status === "ready" ? tiles.join(", ") : status
  useLayoutEffect(() => {
    draws.push(text)
  }, [text])
  return <Text testID="calendar">{text}</Text>
}

const PLACES = {
  _layout: () => (
    <Profiler id="app" onRender={look}>
      <View testID="app" {...touchesOfApp}>
        <Stack />
      </View>
    </Profiler>
  ),
  "(tabs)/_layout": readFile("components/app-tabs.tsx"),
  "(tabs)/(home)/_layout": Stack,
  "(tabs)/(home)/index": () => <Text>home</Text>,
  "(tabs)/calendar/_layout": readFile("app/(tabs)/calendar/_layout.tsx"),
  "(tabs)/calendar/index": Calendar,
  "(tabs)/settings/_layout": Stack,
  "(tabs)/settings/index": () => <Text>settings</Text>,
  "event-details/[uid]": () => <Text>event</Text>,
}

type Props = Record<string, unknown>
const everything = (
  node: ReturnType<typeof screen.toJSON>,
): { props: Props; type: string }[] => {
  const nodes = Array.isArray(node) ? node : [node]
  return nodes.flatMap((one) =>
    one === null || typeof one === "string"
      ? []
      : [one, ...everything((one.children ?? []) as never)],
  ) as never
}
/** The bar in front: a notification puts new tabs over the first ones. */
const barOf = () =>
  everything(screen.toJSON())
    .filter(({ props }) => "navStateRequest" in props)
    .at(-1)
const selectedTab = () =>
  (barOf()?.props.navStateRequest as { selectedScreenKey: string } | undefined)
    ?.selectedScreenKey

/** What each Calendar of the app shows, the one in front last. */
const calendars = () =>
  screen
    .getAllByTestId("calendar", { includeHiddenElements: true })
    .map(({ props }) => props.children as string)

let isRendered = false
/** The bar opens the tab by itself, before our code hears of the press. */
let isOpenInBar = false
/** After each draw of our code. */
function look(): void {
  if (!isRendered || !(isOpenInBar || selectedTab() === "calendar")) return
  const text = calendars().at(-1)!
  if (seen.at(-1) !== text) seen.push(text)
}

/** Calendar is pressed in the native bar. */
const press = () =>
  act(async () => {
    isOpenInBar = true
    ;(barOf()!.props.onTabSelected as (event: object) => void)({
      nativeEvent: {
        selectedScreenKey: "calendar",
        provenance: 1,
        actionOrigin: "user",
      },
    })
  })

const pass = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms))
const touch = (event: string) => fireEvent(screen.getByTestId("app"), event)

const eventAt = (title: string, day = "2026-11-05"): SyncOperation =>
  ({
    do: "put",
    kind: "personalEvent",
    record: "dentist",
    fields: {
      title,
      color: "#E91E63",
      time: {
        startsAt: `${day}T09:00:00.000Z`,
        endsAt: `${day}T10:00:00.000Z`,
      },
    },
  }) as SyncOperation

/** What a sync brings, once Home has drawn. */
async function receive(operation: SyncOperation) {
  await act(async () => {
    await writeSyncOperations([operation])
    await jest.advanceTimersByTimeAsync(20)
  })
}

const OLD = "2026-11-05 10:00 – 11:00 Dentist"
const NEW = "2026-11-05 10:00 – 11:00 Doctor"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
async function start() {
  jest.useFakeTimers({ now: new Date("2026-11-04T12:00:00.000Z") })
  clearAppDatabase(database)
  setTimezonePreference("Europe/Paris")
  draws = []
  isOpenInBar = false
  AppState.currentState = "active"
  await writeSyncOperations([eventAt("Dentist")])
  isRendered = false
  await renderRouter(PLACES, { initialUrl: "/" })
  isRendered = true
  await pass(3_000)
  expect(selectedTab()).toBe("(home)")
  expect(draws.at(-1)).toBe(OLD)
  draws = []
  seen = []
}
beforeEach(start)
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe("a change while Calendar is hidden", () => {
  it("is not drawn at once, and is there before the student comes", async () => {
    await receive(eventAt("Doctor"))
    expect(draws).toEqual([])
    await pass(2_000)
    expect(draws).toEqual([NEW])
    await press()
    await pass(100)
    expect(seen).toEqual([NEW])
  })

  it.each<[string, () => Promise<unknown>]>([
    ["a press in the bar", press],
    ["a link", () => act(async () => router.navigate("/calendar"))],
    [
      "a link to a day",
      () => act(async () => router.navigate("/calendar?focusDate=2026-11-05")),
    ],
    ["a notification", () => act(async () => router.push("/calendar"))],
    [
      "the end of an import",
      async () => {
        await act(async () => router.push("/event-details/dentist"))
        await act(async () => router.dismissTo("/calendar"))
      },
    ],
    [
      "a press, when Calendar was open before",
      async () => {
        await act(async () => router.navigate("/calendar"))
        await act(async () => router.navigate("/"))
        await receive(eventAt("Dentist again"))
        seen = []
        await receive(eventAt("Doctor"))
        return press()
      },
    ],
  ])("is in the first picture after %s", async (_, open) => {
    await receive(eventAt("Doctor"))
    await open()
    await pass(100)
    expect(selectedTab()).toBe("calendar")
    expect(seen).toEqual([NEW])
    // Nothing is left to do later.
    draws = []
    await pass(5_000)
    expect(draws).toEqual([])
  })
})

it("shows at once what the student just added on this phone", async () => {
  await act(async () => {
    await createEvent({
      uid: "lunch",
      title: "Lunch",
      startsAt: new Date("2026-11-04T11:00:00.000Z"),
      endsAt: new Date("2026-11-04T12:00:00.000Z"),
      color: "#E91E63",
      exportedAt: new Date(),
      location: undefined,
      description: undefined,
    })
    await jest.advanceTimersByTimeAsync(20)
  })
  await press()
  expect(seen).toEqual([`2026-11-04 12:00 – 13:00 Lunch, ${OLD}`])
})

describe("the later work", () => {
  it("comes once for several changes, and also when they never stop", async () => {
    for (let i = 0; i < 10; i++) {
      await receive(eventAt(`Doctor ${i}`))
      await pass(100)
    }
    expect(draws).toEqual([])
    for (let i = 10; i < 20; i++) {
      await receive(eventAt(`Doctor ${i}`))
      await pass(100)
    }
    expect(draws).toHaveLength(1)
    expect(draws[0]).toContain("Doctor 1")
  })

  it.each(["touchStart", "touchMove", "touchEnd", "touchCancel"])(
    "waits after a finger: %s",
    async (event) => {
      await receive(eventAt("Doctor"))
      for (let i = 0; i < 4; i++) {
        await pass(1_500)
        await touch(event)
      }
      expect(draws).toEqual([])
      await pass(2_000)
      expect(draws).toEqual([NEW])
    },
  )
})

describe("Calendar under another screen", () => {
  it("follows each change at once under an event page", async () => {
    await press()
    await act(async () => router.push("/event-details/dentist"))
    await pass(100)
    draws = []
    await receive(eventAt("Doctor"))
    expect(draws).toEqual([NEW])
  })

  it("does not when the event page was opened from Home", async () => {
    await act(async () => router.push("/event-details/dentist"))
    await receive(eventAt("Doctor"))
    expect(draws).toEqual([])
  })
})

describe("a second Calendar, opened by a notification", () => {
  const openEvent = () => act(async () => router.push("/event-details/dentist"))
  const openCalendar = () => act(async () => router.push("/calendar"))
  const back = () => act(async () => router.back())

  it("does not stop the first when both wait", async () => {
    await openEvent()
    await openCalendar()
    await back()
    expect(selectedTab()).toBe("(home)")
    expect(calendars()).toEqual([OLD, OLD])
    await receive(eventAt("Doctor"))
    expect(calendars()).toEqual([OLD, OLD])
    await pass(4_000)
    expect(calendars()).toEqual([NEW, NEW])
    await back()
    await back()
    expect(calendars()).toEqual([NEW])
  })

  it("does not stop the first when it opens or closes", async () => {
    await openEvent()
    await receive(eventAt("Doctor"))
    await openCalendar()
    expect(calendars()).toEqual([OLD, NEW])
    await back()
    await back()
    expect(calendars()).toEqual([OLD])
    await pass(2_000)
    expect(calendars()).toEqual([NEW])
  })
})

it("shows the right day and hours after a night in the background", async () => {
  await receive(eventAt("Doctor", "2026-11-10"))
  // The timers of the app stop in the background: only the clock goes on.
  jest.setSystemTime(new Date("2026-11-09T12:00:00.000Z"))
  await act(async () => setTimezonePreference("America/New_York"))
  await press()
  await pass(100)
  // The clock of Calendar follows its focus: the week of the last visit may come first.
  expect(seen.at(-1)).toBe("2026-11-10 04:00 – 05:00 Doctor")
  expect(seen.join()).not.toContain("Dentist")
})

it("never shows what was erased while its work was waiting", async () => {
  await receive(eventAt("Doctor"))
  await act(async () => {
    resetBackendDatabase()
    await jest.advanceTimersByTimeAsync(20)
  })
  await press()
  await pass(5_000)
  expect(seen).toEqual([""])
})
