import { act } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"
import { renderRouter, screen } from "expo-router/testing-library"
import { Text } from "react-native"

import { eventRoute, eventUidFromParam, personalEventFormRoute } from "./routes"

// The real Expo Router round-trip (G3-C4): the route builders' output, pushed
// through the actual path matcher + `useLocalSearchParams` (which decodes a param
// TWICE), must hand the receiving screen back the exact UID — whatever `/`, `?`,
// `#`, `%`, `+`, `@` or `..` it holds. The UID list mirrors routes.test.ts.
const UIDS = [
  "event/12345@example.fr",
  "a?b=c",
  "frag#1",
  "100%",
  "a%2Fb",
  "a%20b",
  "x+y z",
  "..",
  ".",
  "../settings",
  "tilde~2F",
  "Événement-é",
]

function Receiver() {
  const params = useLocalSearchParams<{ uid?: string | string[] }>()
  return <Text testID="uid">{eventUidFromParam(params.uid) ?? "<none>"}</Text>
}

async function mountRouter() {
  await renderRouter(
    {
      index: () => <Text>home</Text>,
      "event-details/[uid]": Receiver,
      "personal-event-form": Receiver,
      settings: () => <Text testID="settings">settings</Text>,
    },
    { initialUrl: "/" },
  )
}

describe("route uid round-trip through Expo Router", () => {
  it.each(UIDS)("event details receives %p intact", async (uid) => {
    await mountRouter()
    await act(() => router.push(eventRoute(uid)))
    expect(screen.queryByTestId("settings")).toBeNull()
    expect(screen.getByTestId("uid")).toHaveTextContent(uid, { exact: true })
  })

  it.each(UIDS)("the personal-event form receives %p intact", async (uid) => {
    await mountRouter()
    await act(() =>
      router.push(personalEventFormRoute(uid, { origin: "event-details" })),
    )
    expect(screen.getByTestId("uid")).toHaveTextContent(uid, { exact: true })
  })
})
