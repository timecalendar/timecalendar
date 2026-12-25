import { expect, it } from "vitest"
import { script, sync, type } from "./cases"
import { SERIES } from "./series"
import { drawHeld, drawSeries } from "./seriesScript"
import { createModel, type SimulatedServer } from "./server"
import { toText } from "./toText"
import { runScript, type WorldOptions } from "./world"

const SCRIPTS = 400

// `pnpm simulate --series` runs other seeds.
it("keeps repeating events whole, also with the version from before them", async () => {
  const met = { series: 0, changedDates: 0, marks: 0 }
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure, seriesMet } = await runScript(drawSeries(seed))
    expect(failure, `pnpm simulate --series --seed ${seed}`).toBeNull()
    met.series += seriesMet.series
    met.changedDates += seriesMet.changedDates
    met.marks += seriesMet.marks
  }
  // Enough of each, or the rules above say nothing.
  for (const [name, count] of Object.entries(met))
    expect(count, name).toBeGreaterThan(SCRIPTS / 2)
}, 120_000)

// `pnpm simulate --held` runs other seeds.
it("keeps what the version from before cannot send, until its update", async () => {
  for (let seed = 1; seed <= SCRIPTS; seed += 1) {
    const { failure } = await runScript(drawHeld(seed))
    expect(failure, `pnpm simulate --held --seed ${seed}`).toBeNull()
  }
}, 120_000)

/**
 * Says of the title typed on device 1 that it lacks the item. No script gets there with
 * the model, which remembers what was deleted and begins a new epoch after a restore.
 */
const lacksTheSeries: NonNullable<WorldOptions["createServer"]> = (options) => {
  const server = createModel(options)
  const refused = [{ field: null, reason: "incomplete" }] as const
  let isSaid = false
  return {
    ...server,
    sync(person, request): ReturnType<SimulatedServer["sync"]> {
      const [edit] = request.changes
      const isAlone = toText(edit?.set) === toText({ title: "typed" })
      if (!edit || !isAlone || isSaid) return server.sync(person, request)
      const served = server.sync(person, { ...request, changes: [] })
      // Neither has a result to replace.
      if ("error" in served || served.answer.restart) return served
      isSaid = true
      const results = [{ id: edit.id, status: "refused", refused }] as const
      return { answer: { ...served.answer, results } }
    },
  }
}

it.each([
  { app: "the version from before", oldApp: true, title: 0 },
  { app: "the version that shows them", oldApp: false, title: 1 },
])(
  "sends a series whole with its rule from $app, when the account lacks it",
  async ({ oldApp, title }) => {
    const actions = [type(1, "typed", title), sync(1), sync(0)]
    const { failure, end } = await runScript(
      script([SERIES], 1, actions, { oldApp }),
      {
        createServer: lacksTheSeries,
      },
    )
    expect(failure).toBeNull()
    const [edit, whole] = (end?.requests ?? [])
      .filter(({ device }) => device === 1)
      .flatMap(({ request }) => request.changes)
    expect(edit?.set).toEqual({ title: "typed" })
    // Not a creation of the student, nor one that goes again.
    expect(whole?.at).toBeNull()
    expect(whole?.replaces).toBeUndefined()
    const [item] = end?.accounts[0] ?? []
    expect(item?.fields).toMatchObject({ title: "typed" })
    if (whole?.kind !== "personalEvent")
      throw new Error("No event was sent whole")
    expect(whole.set?.repeat).toBeTruthy()
    expect(whole.set?.repeat).toEqual(item?.fields.repeat)
  },
)
