import {
  assertCanHoldTo,
  compareTimes,
  holdTo,
  howItEnded,
  parseCores,
  parseMemory,
  parseProcessorSeconds,
  parseProcessorTimes,
  type ProcessorTimes,
  waitForCalmDisk,
  watchMachine,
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

describe("the processor seconds of a server", () => {
  it("are those of its own work and of the system for it", () => {
    const stat =
      "42 (node (main) x) S 1 42 42 0 -1 4194560 9 0 0 0 250 75 8 8 20 0"
    expect(parseProcessorSeconds(stat)).toBe(3.25)
  })

  it("are not known where the system does not say them", async () => {
    expect(parseProcessorSeconds(null)).toBe("not known")
    expect(parseProcessorSeconds("42 (node) S 1")).toBe("not known")
    // One server that is gone, and the sum would be too small.
    const { machine } = await watchMachine([process.pid, undefined], () =>
      Promise.resolve(),
    )
    expect(machine.serversProcessorSeconds).toBe("not known")
  })
})

describe("the cores of the machine", () => {
  it("are fewer than its processors when each one counts as two", () => {
    const text = `CPU(s):                  4
On-line CPU(s) list:     0-3
Model name:              Some processor
  Thread(s) per core:    2
  Core(s) per socket:    2`
    expect(parseCores(text)).toEqual({
      model: "Some processor",
      cores: 2,
      threadsPerCore: 2,
    })
  })

  it("are not known where the system does not say them", () => {
    const nothing = {
      model: "not known",
      cores: "not known",
      threadsPerCore: "not known",
    }
    expect(parseCores(null)).toEqual(nothing)
    expect(parseCores("CPU(s): 4")).toEqual(nothing)
  })
})

describe("the peak memory of a server", () => {
  it("is read in MB", () => {
    const status =
      "VmPeak:\t 1200000 kB\nVmHWM:\t  204800 kB\nVmRSS:\t 1024 kB\n"
    expect(parseMemory(status, "VmHWM")).toBe(200)
    expect(parseMemory(status, "VmRSS")).toBe(1)
  })

  it("is not known where the system does not say it", () => {
    expect(parseMemory(null, "VmHWM")).toBe("not known")
    expect(parseMemory("Name:\tnode\n", "VmHWM")).toBe("not known")
  })
})

describe("a server held to its memory", () => {
  it("asks for the limit, without swap", () => {
    const command = holdTo(768).join(" ")
    expect(command).toMatch(/^systemd-run --user --scope /)
    expect(command).toContain("-p MemoryMax=768M -p MemorySwapMax=0")
  })

  it("needs a system that applies it", () => {
    expect(() => assertCanHoldTo(768, () => "805306368\n")).not.toThrow()
    const cannot = "cannot hold a server to 768 MiB"
    expect(() => assertCanHoldTo(768, () => "max\n")).toThrow(cannot)
    const fail = () => {
      throw new Error("spawnSync systemd-run ENOENT")
    }
    expect(() => assertCanHoldTo(768, fail)).toThrow("ENOENT")
  })

  it("says how it ended", () => {
    const lives = { exitCode: null, signalCode: null }
    expect(howItEnded(lives)).toBeNull()
    expect(howItEnded({ ...lives, signalCode: "SIGKILL" })).toBe("SIGKILL")
    expect(howItEnded({ ...lives, exitCode: 1 })).toBe("exit 1")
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
