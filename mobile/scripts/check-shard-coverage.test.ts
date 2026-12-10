import { mkdtempSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"

import { mergeCoverage, thresholdErrors } from "./check-shard-coverage"

// Two statements on separate lines; each shard runs one of them.
function shard(
  dir: string,
  name: string,
  file: string,
  hits: [number, number],
) {
  const loc = (line: number) => ({
    start: { line, column: 0 },
    end: { line, column: 10 },
  })
  const coverage = {
    [file]: {
      path: file,
      statementMap: { "0": loc(1), "1": loc(2) },
      fnMap: {},
      branchMap: {},
      s: { "0": hits[0], "1": hits[1] },
      f: {},
      b: {},
    },
  }
  const out = join(dir, `${name}.json`)
  writeFileSync(out, JSON.stringify(coverage))
  return out
}

describe("check-shard-coverage", () => {
  const dir = mkdtempSync(join(tmpdir(), "shard-coverage-"))
  const file = "/virtual/src/logic/module.ts"
  const first = shard(dir, "first", file, [1, 0])
  const second = shard(dir, "second", file, [0, 1])
  const gate = { "/virtual/src/logic/": { lines: 90 } }

  it("fails a shard on its own, as jest --shard would against the full threshold", () => {
    expect(thresholdErrors(mergeCoverage([first]), gate)).toEqual([
      'Jest: Coverage for lines (50%) does not meet "/virtual/src/logic/" threshold (90%)',
    ])
  })

  it("passes once the shards' hit counts are merged", () => {
    const map = mergeCoverage([first, second])
    expect(map.getCoverageSummary().lines.pct).toBe(100)
    expect(thresholdErrors(map, gate)).toEqual([])
  })

  it("reports a threshold group that no merged file reaches", () => {
    expect(
      thresholdErrors(mergeCoverage([first, second]), {
        "/virtual/src/missing/": { lines: 90 },
      }),
    ).toEqual(["Jest: Coverage data for /virtual/src/missing/ was not found."])
  })
})
