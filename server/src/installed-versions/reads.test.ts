import { RecordedAnswer } from "installed-versions/exchange"
import {
  fields,
  judge,
  maybe,
  oneOf,
  routeOf,
  RouteReads,
} from "installed-versions/reads"

describe("judge", () => {
  const reads: RouteReads = {
    answer: [
      fields({
        name: "text",
        kind: oneOf("cm", "td"),
        startsAt: "date",
        place: maybe("text"),
        school: fields({ code: "text" }),
      }),
    ],
  }
  const lesson = {
    name: "Brume",
    kind: "cm",
    startsAt: "2030-09-02T08:00:00.000Z",
    place: "Salle Cumulus",
    school: { code: "nuages" },
  }
  const answer = (body: unknown, status = 200): RecordedAnswer => ({
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
    body,
  })
  const judgeLesson = (change: object) =>
    judge(reads, answer([lesson]), answer([{ ...lesson, ...change }]))

  it("accepts the same answer, a new field and another 2xx", () => {
    expect(judgeLesson({})).toEqual([])
    expect(
      judgeLesson({ isNew: true, school: { code: "a", isNew: 1 } }),
    ).toEqual([])
    expect(judge(reads, answer([lesson]), answer([lesson], 201))).toEqual([])
  })

  it.each([
    ["a missing field", { name: undefined }, "[].name is missing"],
    ["a null field", { name: null }, "[].name is null"],
    ["another type", { name: 12 }, "[].name is number 12, the app reads text"],
    [
      "an unknown value",
      { kind: "tp" },
      '[].kind is the text "tp", the app reads one of cm, td',
    ],
    [
      "a date in another form",
      { startsAt: "02/09/2030 08:00" },
      '[].startsAt is the text "02/09/2030 08:00", the app reads date',
    ],
    ["a missing object", { school: undefined }, "[].school is missing"],
    ["a missing field below", { school: {} }, "[].school.code is missing"],
    [
      "a field that can be empty, and is always empty now",
      { place: null },
      "[].place is not filled any more, the recording has a value",
    ],
  ])("names the field: %s", (_, change, line) => {
    expect(judgeLesson(change)).toEqual([line])
  })

  it("refuses an answer that lost its rows", () => {
    expect(judge(reads, answer([lesson]), answer([]))).toEqual([
      "[] is not filled any more, the recording has a value",
    ])
  })

  it("refuses an error, and an answer that is not JSON", () => {
    expect(
      judge(reads, answer([lesson]), answer({ message: "no" }, 400)),
    ).toEqual(['the status is 400, it was 200. Answer: {"message":"no"}'])
    expect(
      judge(reads, answer([lesson]), {
        ...answer([lesson]),
        headers: { "content-type": "text/plain" },
      }),
    ).toEqual(["the answer is not JSON (header Content-Type)"])
  })

  it("compares the status and the headers for an app that reads them", () => {
    const strict: RouteReads = {
      exactStatus: true,
      headers: { etag: "strong", "content-language": "same" },
    }
    const guide = {
      status: 304,
      headers: { etag: '"1"', "content-language": "fr" },
    }
    const other = {
      status: 304,
      headers: { etag: 'W/"1"', "content-language": "en" },
    }
    expect(judge(strict, guide, guide)).toEqual([])
    expect(judge(strict, guide, { ...guide, status: 200 })).toHaveLength(1)
    expect(judge(strict, guide, other)).toEqual([
      "the header ETag is missing or weak",
      "the header Content-Language is en, it was fr",
    ])
  })
})

it("finds the route of a request", () => {
  const version = {
    name: "test",
    routes: { "GET /schools": {}, "GET /schools/{id}/groups": {} },
  }
  const route = (method: string, path: string) =>
    routeOf(version, { method, path })

  expect(route("GET", "/schools?page=1")).toBe("GET /schools")
  expect(route("GET", "/schools/12/groups")).toBe("GET /schools/{id}/groups")
  expect(route("POST", "/schools")).toBeUndefined()
  expect(route("GET", "/schools/12")).toBeUndefined()
})
