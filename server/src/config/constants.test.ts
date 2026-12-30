describe("database pool configuration constants", () => {
  const originalPoolMax = process.env.DATABASE_POOL_MAX
  const originalPoolTimeout = process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS

  const loadConstants = () => {
    let loaded: typeof import("config/constants") | undefined
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      loaded = require("config/constants") as typeof import("config/constants")
    })
    return loaded!
  }

  afterEach(() => {
    if (originalPoolMax === undefined) delete process.env.DATABASE_POOL_MAX
    else process.env.DATABASE_POOL_MAX = originalPoolMax
    if (originalPoolTimeout === undefined)
      delete process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS
    else process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS = originalPoolTimeout
  })

  it("defaults DATABASE_POOL_MAX to 10 and DATABASE_POOL_CONNECTION_TIMEOUT_MS to 10_000", () => {
    delete process.env.DATABASE_POOL_MAX
    delete process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS

    const constants = loadConstants()
    expect(constants.DATABASE_POOL_MAX).toBe(10)
    expect(constants.DATABASE_POOL_CONNECTION_TIMEOUT_MS).toBe(10_000)
  })

  it("allows overriding DATABASE_POOL_MAX and connection timeout via env and ignores invalid values", () => {
    process.env.DATABASE_POOL_MAX = "15"
    process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS = "5000"

    let constants = loadConstants()
    expect(constants.DATABASE_POOL_MAX).toBe(15)
    expect(constants.DATABASE_POOL_CONNECTION_TIMEOUT_MS).toBe(5_000)

    process.env.DATABASE_POOL_MAX = "0"
    process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS = "not-a-number"

    constants = loadConstants()
    expect(constants.DATABASE_POOL_MAX).toBe(10)
    expect(constants.DATABASE_POOL_CONNECTION_TIMEOUT_MS).toBe(10_000)
  })
})
