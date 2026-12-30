require("dotenv").config({ path: `${__dirname}/../.env`, quiet: true })

import { SharedDatabaseModule } from "@lyrolab/nest-shared/database"
import { WTF_DEBUG } from "config/constants"
import { sleep } from "modules/shared/helpers/sleep"
import { clearNestTestApps } from "test-utils/create-nest-app"

const destroyLoadedPublicHttpPools = () => {
  const pools = (
    globalThis as unknown as Record<string, Set<() => void> | undefined>
  ).__timecalendarDestroyPublicHttpPools
  if (!pools) return
  for (const destroy of pools) destroy()
}
// Importing this module evaluates `SharedDatabaseModule.forTest({ entities })`,
// which registers the entity list on the module's static state so the
// `beforeAll(setupTestDatabase)` below can build the worker schema before any
// test compiles a module.
import "test-utils/typeorm/typeorm-test-module"

// Set WTF_DEBUG to debug the "Jest did not exit one second after the test run has completed." error.
// Load wtfnode only then: it wraps the timers and events of Node, which all the
// files of a worker share. Loaded for each file, it made every request slower
// than in the file before, up to seconds.
const wtf = WTF_DEBUG
  ? (require("wtfnode") as typeof import("wtfnode"))
  : undefined

/** Modules mock */
jest.mock("config/firebase.ts", () => ({}))
// todo: export esiee as provider
jest.mock("modules/storage/firestore", () => ({
  appFirestore: { get: () => Promise.resolve({}) },
}))

jest.setTimeout(60000)

// Each Jest worker owns an isolated `${db}_test_${JEST_WORKER_ID}` database,
// created and schema-synced once here. This is what lets the suite run in
// parallel (no shared test DB) — the bespoke serial runner is gone.
beforeAll(() => SharedDatabaseModule.setupTestDatabase())

// Truncate every table between tests on the worker's DataSource.
beforeEach(() => SharedDatabaseModule.clearTestDatabase())

afterEach(() => {
  destroyLoadedPublicHttpPools()
})

afterAll(async () => {
  destroyLoadedPublicHttpPools()
  await clearNestTestApps()
  await SharedDatabaseModule.closeTestConnection()

  if (wtf) {
    wtf.dump()
    await sleep(5000).then(() => wtf.dump())
  }
})
