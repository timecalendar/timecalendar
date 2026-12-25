import {
  compareTimes,
  parsePeakMemory,
  parseProcessorTimes,
  type ProcessorTimes,
  waitForCalmDisk,
} from "./machine-watch"

const STAT = `cpu  100 5 50 800 40 0 5 0 7 0
cpu0 50 2 25 400 20 0 3 0 3 0
intr 1234`
const NOT_KNOWN = { diskWaitPercent: "not known", idlePercent: "not known" }

describe("the use of the machine", () => {
  it("comes from the line of all processors", () => {
    expect(parseProcessorTimes(STAT)).toEqual({
      all: 1_000,
      idle: 800,
      disk: 40,
    })
  })

  it("is the share between two moments", () => {
    const before = { all: 1_000, idle: 800, disk: 40 }
    const after = { all: 2_000, idle: 1_020, disk: 65 }
    expect(compareTimes(before, after)).toEqual({
      diskWaitPercent: 2.5,
      idlePercent: 22,
    })
  })

  it("is not known where the system does not say it", () => {
    expect(parseProcessorTimes(null)).toBeNull()
    expect(parseProcessorTimes("cpu  1 2")).toBeNull()
    const times = { all: 1_000, idle: 800, disk: 40 }
    expect(compareTimes(null, times)).toEqual(NOT_KNOWN)
    expect(compareTimes(times, null)).toEqual(NOT_KNOWN)
    expect(compareTimes(times, times)).toEqual(NOT_KNOWN)
  })
})

describe("the peak memory of a server", () => {
  it("is read in MB", () => {
    const status =
      "VmPeak:\t 1200000 kB\nVmHWM:\t  204800 kB\nVmRSS:\t 1024 kB\n"
    expect(parsePeakMemory(status)).toBe(200)
  })

  it("is not known where the system does not say it", () => {
    expect(parsePeakMemory(null)).toBe("not known")
    expect(parsePeakMemory("Name:\tnode\n")).toBe("not known")
  })
})

describe("the wait for a calm disk", () => {
  /** Reads this disk wait in each second. The last one stays. */
  const watch = (percents: number[]) => {
    let times: ProcessorTimes = { all: 0, idle: 0, disk: 0 }
    let reads = 0
    const waitASecond = jest.fn(() => Promise.resolve())
    const read = () => {
      if (reads > 0) {
        const disk = percents[Math.min(reads, percents.length) - 1]
        times = {
          all: times.all + 1_000,
          idle: times.idle + 500,
          disk: times.disk + disk * 10,
        }
      }
      reads += 1
      return times
    }
    return { read, waitASecond }
  }

  it("ends after five calm seconds in a row", async () => {
    const { read, waitASecond } = watch([30, 12, 0, 0, 0, 0, 4, 0.5])
    await expect(waitForCalmDisk(read, waitASecond)).resolves.toBe(12)
    expect(waitASecond).toHaveBeenCalledTimes(12)
  })

  it("fails clearly when the disk never rests", async () => {
    const { read, waitASecond } = watch([0, 0, 0, 7.5])
    await expect(waitForCalmDisk(read, waitASecond)).rejects.toThrow(
      "The disk is not calm after 180 seconds: the machine still waits for it 7.5% of the time",
    )
    expect(waitASecond).toHaveBeenCalledTimes(180)
  })

  it("does not hold a system that says nothing of its disk", async () => {
    await expect(
      waitForCalmDisk(
        () => null,
        () => Promise.resolve(),
      ),
    ).resolves.toBe("not known")
  })
})
