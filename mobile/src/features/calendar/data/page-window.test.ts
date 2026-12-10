import { MOUNTED_PAGE_RADIUS } from "./page-window"

describe("page window", () => {
  it("mounts the centre page and two neighbours on each side", () => {
    expect(MOUNTED_PAGE_RADIUS).toBe(2)
  })
})
