import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { hideAsync } from "expo-splash-screen"
import { useEffect } from "react"
import { Text } from "react-native"

import { createBootstrapStage } from "@/features/legacy-migration/data/bootstrap"

import { BootstrapGate } from "./bootstrap-gate"

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

it("orders schema, environment recovery, migration and every application consumer without timeout", async () => {
  jest.useFakeTimers()
  const order: string[] = []
  const schema = deferred(),
    environment = deferred(),
    migration = deferred()
  const initialize = (name: string, stage: ReturnType<typeof deferred>) =>
    createBootstrapStage(async () => {
      order.push(name)
      await stage.promise
    })
  function Consumers() {
    useEffect(() => {
      order.push(
        "routing",
        "changelog",
        "calendar-sync",
        "activity",
        "push",
        "ota",
        "outbox",
      )
    }, [])
    return <Text>App mounted</Text>
  }
  await render(
    <BootstrapGate initialize={initialize("schema", schema)}>
      <BootstrapGate initialize={initialize("environment", environment)}>
        <BootstrapGate initialize={initialize("migration", migration)}>
          <Consumers />
        </BootstrapGate>
      </BootstrapGate>
    </BootstrapGate>,
  )
  expect(order).toEqual(["schema"])
  await act(async () => {
    jest.advanceTimersByTime(60_000)
  })
  expect(screen.queryByText("App mounted")).toBeNull()
  await act(async () => {
    schema.resolve()
  })
  expect(order).toEqual(["schema", "environment"])
  await act(async () => {
    environment.resolve()
  })
  expect(order).toEqual(["schema", "environment", "migration"])
  await act(async () => {
    jest.advanceTimersByTime(60_000)
  })
  expect(screen.queryByText("App mounted")).toBeNull()
  await act(async () => {
    migration.resolve()
  })
  expect(order).toEqual([
    "schema",
    "environment",
    "migration",
    "routing",
    "changelog",
    "calendar-sync",
    "activity",
    "push",
    "ota",
    "outbox",
  ])
  jest.useRealTimers()
})

it("shares schema work across concurrent callers and rejects failed prerequisites", async () => {
  const work = deferred()
  const operation = jest.fn(() => work.promise)
  const initialize = createBootstrapStage(operation)
  const one = initialize(),
    two = initialize()
  expect(one).toBe(two)
  work.resolve()
  await one
  expect(operation).toHaveBeenCalledTimes(1)
  const failure = createBootstrapStage(async () => {
    throw new Error("failed")
  })
  await expect(failure()).rejects.toThrow("failed")
})

it("runs a failed stage again on the next call instead of replaying the rejection", async () => {
  const operation = jest
    .fn<Promise<void>, []>()
    .mockRejectedValueOnce(new Error("transient"))
    .mockResolvedValueOnce(undefined)
  const initialize = createBootstrapStage(operation)
  await expect(initialize()).rejects.toThrow("transient")
  await expect(initialize()).resolves.toBeUndefined()
  await expect(initialize()).resolves.toBeUndefined()
  expect(operation).toHaveBeenCalledTimes(2)
})

it("shows a bilingual retry above a released native splash and really retries", async () => {
  ;(hideAsync as jest.Mock).mockClear()
  const operation = jest
    .fn<Promise<void>, []>()
    .mockRejectedValueOnce(new Error("disk full"))
    .mockResolvedValueOnce(undefined)
  await render(
    <BootstrapGate initialize={createBootstrapStage(operation)}>
      <Text>App mounted</Text>
    </BootstrapGate>,
  )
  await waitFor(() =>
    expect(screen.getByText("TimeCalendar couldn’t start")).toBeTruthy(),
  )
  expect(hideAsync).toHaveBeenCalled()
  expect(screen.queryByText("App mounted")).toBeNull()
  expect(screen.getByTestId("bootstrap-retry").props.accessibilityRole).toBe(
    "button",
  )
  fireEvent.press(screen.getByTestId("bootstrap-retry"))
  await waitFor(() => expect(screen.getByText("App mounted")).toBeTruthy())
  expect(operation).toHaveBeenCalledTimes(2)
})
