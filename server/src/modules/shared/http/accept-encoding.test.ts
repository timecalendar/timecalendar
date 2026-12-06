import { acceptsGzip } from "./accept-encoding"

describe("acceptsGzip", () => {
  it("accepts gzip with default or positive q-value", () => {
    expect(acceptsGzip("gzip, deflate, br")).toBe(true)
    expect(acceptsGzip("br, gzip;q=0.5")).toBe(true)
    expect(acceptsGzip(["deflate", "GZIP"])).toBe(true)
  })

  it("rejects absent gzip or gzip;q=0", () => {
    expect(acceptsGzip(undefined)).toBe(false)
    expect(acceptsGzip("")).toBe(false)
    expect(acceptsGzip("br, deflate")).toBe(false)
    expect(acceptsGzip("gzip;q=0")).toBe(false)
    expect(acceptsGzip("br, gzip; q=0.0, deflate")).toBe(false)
  })
})
