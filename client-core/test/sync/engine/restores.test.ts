import { describe, expect, it } from "vitest"
import type { SyncOperation } from "../../../src/sync/contract"
import { getCommonPoint } from "../simulator/commonPoint"
import {
  ACCOUNT,
  createDevice,
  EPOCH_A,
  EPOCH_B,
  EPOCH_C,
  event,
  iso,
  joined,
  live,
  NOW,
  page,
  restart,
  row,
  setTitle,
  TASK,
  task,
} from "./device"

// A restore of the server, seen by one device (D11, and the review of T50).

const at = (epoch: string, position: number) => ({ epoch, position })
const course = (
  restores: ReturnType<typeof at>[],
  now: ReturnType<typeof at>,
) => ({
  ...now,
  restores,
})

describe("getCommonPoint", () => {
  it("adds to each list the epoch and the position of its side", () => {
    const device = course([at(EPOCH_A, 50)], at(EPOCH_B, 70))
    const server = course([at(EPOCH_A, 30)], at(EPOCH_C, 80))
    expect(getCommonPoint(device, server)).toBe(30)
    expect(getCommonPoint(server, device)).toBe(30)
  })

  it("is where the device was, when the account went further before the restore", () => {
    const server = course([at(EPOCH_A, 50)], at(EPOCH_B, 60))
    expect(getCommonPoint(course([], at(EPOCH_A, 41)), server)).toBe(41)
    expect(getCommonPoint(course([], at(EPOCH_A, 81)), server)).toBe(50)
  })

  it("is the last epoch they share, whatever the numbers of the others", () => {
    const device = course([at(EPOCH_A, 10)], at(EPOCH_B, 20))
    const server = course([at(EPOCH_A, 10), at(EPOCH_B, 15)], at(EPOCH_C, 5))
    expect(getCommonPoint(device, server)).toBe(15)
  })

  it("is zero when they share nothing", () => {
    expect(
      getCommonPoint(course([], at(EPOCH_A, 41)), course([], at(EPOCH_B, 90))),
    ).toBe(0)
  })
})

const RESTORED = [at(EPOCH_A, 50)]

describe("a restore of the server", () => {
  it("sends again an edit accepted above the position, with its id and its time", async () => {
    const edit = row({ id: "edit", accepted: 81, seen: 60, at: iso(NOW - 5) })
    const device = await createDevice(
      joined({}, [event({ title: "Mine" })], [edit]),
    )
    device.answer(
      restart(EPOCH_B, RESTORED),
      page({
        epoch: EPOCH_B,
        restores: RESTORED,
        records: [live(event({ title: "Before" }), 30)],
        position: 50,
      }),
      page({
        epoch: EPOCH_B,
        results: [{ id: "edit", status: "ok", version: 51 }],
        records: [live(event({ title: "Mine" }), 51)],
        position: 51,
      }),
    )
    await device.client.syncNow()
    expect(device.requests[2]).toMatchObject({
      epoch: EPOCH_B,
      position: 50,
      changes: [
        { id: "edit", at: iso(NOW - 5), seen: 41, set: { title: "Mine" } },
      ],
    })
    const { queue, records } = await device.read()
    expect(queue).toEqual([])
    expect(records[0]?.fields.title).toBe("Mine")
  })

  it("never compares a version with the position of another epoch", async () => {
    // Accepted at 35, forgotten by a restore to 30, and the account is at 80 now.
    const edit = row({ id: "edit", accepted: 35, seen: 20 })
    const device = await createDevice(
      joined({ position: 34 }, [event({ title: "Mine" })], [edit]),
    )
    const restores = [at(EPOCH_A, 30)]
    device.answer(
      restart(EPOCH_B, restores),
      page({
        epoch: EPOCH_B,
        restores,
        records: [live(event({ title: "Before" }), 30)],
        position: 80,
      }),
    )
    await device.client.syncNow()
    expect(device.requests[2]?.changes).toMatchObject([
      { id: "edit", seen: 20, set: { title: "Mine" } },
    ])
  })
})

describe("the download after a restore", () => {
  it("keeps the memory and the data of before until the comparison", async () => {
    const edit = row({ id: "edit" })
    const device = await createDevice(
      joined({}, [event({ title: "Mine" })], [edit]),
    )
    const before = await device.read()
    device.answer(
      restart(EPOCH_B, RESTORED),
      page({
        epoch: EPOCH_B,
        restores: RESTORED,
        records: [live(event({ title: "Before" }), 30)],
        position: 30,
        more: true,
        count: null,
      }),
    )
    await device.client.syncNow()
    const { memory, records, queue, download } = await device.read()
    expect(memory).toEqual({ ...before.memory, lastError: "NO_ANSWER" })
    expect(records).toEqual(before.records)
    expect(queue).toEqual(before.queue)
    expect(download).toMatchObject({ epoch: EPOCH_B, position: 30 })

    // The next run goes on from there.
    device.answer(
      page({ epoch: EPOCH_B, records: [live(task("read"), 45)], position: 50 }),
    )
    await device.client.syncNow()
    expect(device.requests[3]).toMatchObject({ epoch: EPOCH_B, position: 30 })
    const after = await device.read()
    expect(after.memory).toMatchObject({
      epoch: EPOCH_B,
      position: 50,
      restores: RESTORED,
    })
    expect(
      after.records.map(({ fields }) => fields.title ?? fields.text),
    ).toEqual(["Mine", "read"])
    expect(after.download).toBeNull()
  })

  it("erases the download when the server is restored again meanwhile", async () => {
    const device = await createDevice(joined())
    const twice = [...RESTORED, at(EPOCH_B, 40)]
    device.answer(
      restart(EPOCH_B, RESTORED),
      page({
        epoch: EPOCH_B,
        restores: RESTORED,
        records: [live(task("only in B"), 45)],
        position: 45,
        more: true,
        count: null,
      }),
      restart(EPOCH_C, twice),
      async () => {
        const { download } = await device.read()
        expect(download).toEqual({
          account: ACCOUNT,
          epoch: EPOCH_C,
          position: 0,
          restores: twice,
          count: null,
        })
        expect(await device.storage.readDownload()).toEqual([])
        return {
          status: "ok",
          answer: page({
            epoch: EPOCH_C,
            restores: twice,
            records: [live(event(), 30)],
            position: 40,
          }),
        }
      },
    )
    await device.client.syncNow()
    const { records, memory } = await device.read()
    expect(memory).toMatchObject({ epoch: EPOCH_C, restores: twice })
    expect(records.map(({ record }) => record)).not.toContain(TASK)
  })

  it("decides again when the student writes during the comparison", async () => {
    const device = await createDevice(joined())
    device.answer(restart(EPOCH_B, RESTORED), () => {
      // The write after this one is the comparison.
      device.beforeNextWrite(() => {
        device.beforeNextWrite(() => device.save([setTitle("Typed now")]))
        return Promise.resolve()
      })
      return {
        status: "ok",
        answer: page({
          epoch: EPOCH_B,
          restores: RESTORED,
          records: [live(event({ title: "Before" }), 30)],
          position: 50,
        }),
      }
    })
    await device.client.syncNow()
    expect(device.requests[2]?.changes).toMatchObject([
      { set: { title: "Typed now" }, seen: 41 },
    ])
  })
})

describe("an event deleted here and not sent yet", () => {
  const deletion = row({ id: "deletion", action: "delete", fields: [] })
  const stored = (): SyncOperation[] => joined({}, [], [deletion])

  it("keeps its tasks away in a download", async () => {
    const device = await createDevice(stored())
    device.answer(
      restart(EPOCH_B, RESTORED),
      page({
        epoch: EPOCH_B,
        restores: RESTORED,
        records: [live(event(), 30), live(task("read"), 31)],
        position: 50,
        count: 2,
      }),
    )
    await device.client.syncNow()
    expect((await device.read()).records).toEqual([])
    expect(device.requests[2]?.changes).toMatchObject([
      { id: "deletion", delete: true },
    ])
  })

  it("keeps its tasks away in a page asked before the deletion", async () => {
    const device = await createDevice(joined())
    device.answer(async () => {
      await device.save([
        { do: "delete", kind: "personalEvent", record: event().record },
      ])
      return {
        status: "ok",
        answer: page({
          records: [live(task("read"), 42)],
          position: 42,
          count: 2,
        }),
      }
    })
    await device.client.syncNow()
    expect((await device.read()).records).toEqual([])
  })
})
