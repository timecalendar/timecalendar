// The Android date dialog through the real code of @expo/ui, with only its native
// views replaced. The native dialog reads and confirms UTC days, whatever the zone
// of the phone; everything above it speaks local Dates.
//
// A test process has one zone, so each group sets its own: Node follows
// `process.env.TZ`, and only the real one, outside the sandbox of Jest.
import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { formatInTimeZone, fromZonedTime } from "date-fns-tz"
import { runInThisContext } from "node:vm"

import { DateTimePicker } from "@/components/chrome"
import { DateTimeField } from "@/design/field/date-time-field"
import { usePlatform } from "@/test-support/platform"

jest.mock("expo", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native")
  return {
    ...jest.requireActual("expo"),
    requireNativeModule: () => ({ getMaterialColors: () => ({}) }),
    requireNativeView: (_module: string, name: string) =>
      function NativeView(props: object) {
        return React.createElement(View, { ...props, testID: name })
      },
  }
})

// The tests of this project resolve files as an iPhone does.
jest.mock("@expo/ui/community/datetime-picker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { dirname, join } = require("node:path")
  const picker = require.resolve("@expo/ui/community/datetime-picker")
  return jest.requireActual(join(dirname(picker), "DateTimePicker.android.js"))
})

const env = runInThisContext("process.env") as NodeJS.ProcessEnv
const zoneOfProcess = env["TZ"]

function setZone(zone: string | undefined) {
  if (zone === undefined) delete env["TZ"]
  else env["TZ"] = zone
}

const nativeDialog = (name = "DatePickerDialogView") =>
  screen.getByTestId(name).props as {
    initialDate: number
    onDateSelected: (event: { nativeEvent: { date: number } }) => void
    onDismissRequest: () => void
  }

/** The day that the native dialog shows when it opens. */
const shownDay = () => new Date(nativeDialog().initialDate).toISOString()

const confirm = (date: number, name?: string) =>
  act(async () => nativeDialog(name).onDateSelected({ nativeEvent: { date } }))

const utcDay = (day: string) => Date.parse(`${day}T00:00:00.000Z`)

const local = (day: string, hours: number, minutes: number) => {
  const [year, month, date] = day.split("-").map(Number)
  return new Date(year!, month! - 1, date, hours, minutes)
}

const describing = (date: Date) => ({
  timestamp: date.getTime(),
  utcOffset: -date.getTimezoneOffset(),
})

/** The start of an event in the time of a school. */
async function renderStart(zone: string, value: Date) {
  const onChange = jest.fn()
  await render(
    <DateTimeField
      testID="starts"
      label="Starts"
      variant="grouped"
      zone={zone}
      value={value}
      formatValue={String}
      formatDate={(date) => formatInTimeZone(date, zone, "yyyy-MM-dd")}
      formatTime={(date) => formatInTimeZone(date, zone, "HH:mm")}
      onChange={onChange}
    />,
  )
  return onChange
}

// From the day of the value to the day picked.
const DAYS = [
  ["2030-01-15", "2030-10-16"], // winter to summer
  ["2030-10-16", "2030-01-15"], // summer to winter
  ["2030-03-30", "2030-03-31"], // to the day the clocks go forward in Paris
  ["2030-03-31", "2030-04-01"],
  ["2030-10-26", "2030-10-27"], // to the day they go back
  ["2030-10-27", "2030-10-28"],
  ["2028-02-28", "2028-02-29"],
  ["2028-02-29", "2029-01-01"],
  ["2029-12-31", "2030-01-01"],
  ["2030-01-15", "1970-01-01"],
  ["1970-01-01", "1970-01-02"],
] as const

describe.each([
  "Europe/Paris",
  "UTC",
  "Pacific/Kiritimati",
  "Pacific/Pago_Pago",
  "America/St_Johns",
])("on an Android phone in %s", (zone) => {
  usePlatform("android")
  beforeAll(() => setZone(zone))
  afterAll(() => setZone(zoneOfProcess))

  it("is in that zone", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
  })

  describe.each(DAYS)("from %s to %s", (from, to) => {
    // Early, late and in between: the UTC day of each is another one somewhere.
    it.each([
      [0, 5],
      [9, 30],
      [23, 55],
    ])("keeps the day picked, at %i:%i", async (hours, minutes) => {
      const onValueChange = jest.fn()
      await render(
        <DateTimePicker
          mode="date"
          value={local(from, hours, minutes)}
          onValueChange={onValueChange}
        />,
      )
      expect(shownDay()).toBe(`${from}T00:00:00.000Z`)

      await confirm(utcDay(to))
      const picked = local(to, hours, minutes)
      expect(onValueChange.mock.calls).toEqual([
        [{ nativeEvent: describing(picked) }, picked],
      ])
    })

    it("gives that day to a field that shows the time of a school", async () => {
      const at = (day: string) =>
        fromZonedTime(`${day}T09:30:00`, "Europe/Paris")
      const onChange = await renderStart("Europe/Paris", at(from))
      await fireEvent.press(screen.getByTestId("starts-date"))
      expect(shownDay()).toBe(`${from}T00:00:00.000Z`)

      await confirm(utcDay(to))
      expect(onChange.mock.calls).toEqual([[at(to)]])
    })
  })

  it.each([
    // Paris skips 02:15 on this day, and UTC does not.
    ["UTC", "2030-03-30T02:15Z", "2030-03-31", "2030-03-31T02:15Z"],
    // Santiago skips midnight on this day: the hour that follows is still on it.
    [
      "America/Santiago",
      "2024-09-02T00:00-04:00",
      "2024-09-08",
      "2024-09-08T01:00-03:00",
    ],
  ])("keeps the hour of a school in %s", async (school, from, to, expected) => {
    const onChange = await renderStart(school, new Date(from))
    await fireEvent.press(screen.getByTestId("starts-date"))
    await confirm(utcDay(to))
    expect(onChange.mock.calls).toEqual([[new Date(expected)]])
  })

  it("reports no day when it is dismissed, and the value to onChange", async () => {
    const value = local("2030-01-15", 23, 55)
    const onChange = jest.fn()
    const onDismiss = jest.fn()
    const onValueChange = jest.fn()
    const view = await render(
      <DateTimePicker
        value={value}
        onDismiss={onDismiss}
        onValueChange={onValueChange}
      />,
    )
    await act(async () => nativeDialog().onDismissRequest())
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onValueChange).not.toHaveBeenCalled()

    await view.rerender(<DateTimePicker value={value} onChange={onChange} />)
    await act(async () => nativeDialog().onDismissRequest())
    expect(onChange.mock.calls).toEqual([
      [{ type: "dismissed", nativeEvent: describing(value) }, value],
    ])
  })

  it("leaves the time dialog on the instant", async () => {
    const value = local("2030-01-15", 23, 55)
    const picked = local("2030-01-15", 8, 5)
    const onValueChange = jest.fn()
    await render(
      <DateTimePicker
        mode="time"
        value={value}
        onValueChange={onValueChange}
      />,
    )
    expect(nativeDialog("TimePickerDialogView").initialDate).toBe(
      value.getTime(),
    )
    await confirm(picked.getTime(), "TimePickerDialogView")
    expect(onValueChange.mock.calls).toEqual([
      [{ nativeEvent: describing(picked) }, picked],
    ])
  })
})
