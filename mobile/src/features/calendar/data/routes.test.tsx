import { router, useLocalSearchParams } from "expo-router"
import { act, renderRouter, screen } from "expo-router/testing-library"
import { Text } from "react-native"

import { eventRoute, eventUidFromParam } from "./routes"

// Pure routing logic (90% data gate): BOTH kinds now open the unified event-details
// screen keyed only on the uid (ADR 024 / decision 4) — the destination no longer
// discriminates on origin. The personal-event edit form is reached via the details
// screen's Edit header action, not the tap.
describe("eventRoute", () => {
  it("routes an event to the unified event-details screen by uid", () => {
    expect(eventRoute("ev-1")).toBe("/event-details/ev-1")
  })

  it.each([
    ["a/b@school.fr", "/event-details/a%2Fb%40school.fr"],
    ["a?b=1", "/event-details/a%3Fb%3D1"],
    ["a#b", "/event-details/a%23b"],
    ["50%", "/event-details/50%25"],
  ])("encodes %p into one path segment", (uid, path) => {
    expect(eventRoute(uid)).toBe(path)
  })
})

describe("eventUidFromParam", () => {
  it("returns an already-decoded uid untouched, even with a lone %", () => {
    expect(eventUidFromParam("50%")).toBe("50%")
    expect(eventUidFromParam("a/b?c#d")).toBe("a/b?c#d")
  })

  it("normalises the param shape", () => {
    expect(eventUidFromParam(["first", "second"])).toBe("first")
    expect(eventUidFromParam([])).toBeUndefined()
    expect(eventUidFromParam("")).toBeUndefined()
    expect(eventUidFromParam(undefined)).toBeUndefined()
  })
})

// Through the REAL Expo Router: what the details screen receives for a uid
// pushed via eventRoute. Pins the decode contract so a router upgrade that
// changes it fails here, not on a device.
function DetailsProbe() {
  const { uid } = useLocalSearchParams<{ uid?: string | string[] }>()
  return <Text testID="uid">{eventUidFromParam(uid) ?? "<none>"}</Text>
}

describe("eventRoute through Expo Router", () => {
  it.each([
    "plain-uid",
    "040000008200E00074C5B7101A82E008@google.com",
    "a/b/c",
    "a?b=1",
    "a#b",
    "50%",
    "x y",
  ])("round-trips %p to the details screen", async (uid) => {
    await renderRouter(
      {
        index: () => <Text>home</Text>,
        "event-details/[uid]": DetailsProbe,
      },
      { initialUrl: "/" },
    )
    await act(async () => {
      router.push(eventRoute(uid))
    })
    expect(screen.getByTestId("uid")).toHaveTextContent(uid)
  })
})
