import {
  QueryClient,
  QueryClientProvider,
  useIsRestoring,
  useQuery,
} from "@tanstack/react-query"
import { render, waitFor } from "@testing-library/react-native"
import { Text } from "react-native"

import { mmkvQueryStorage, STORAGE_KEYS } from "@/storage"

import { SchoolSelectionPersistenceProvider } from "./school-selection-persistence-provider"

function makePersistedSchoolsBlob(names: string[]): string {
  return JSON.stringify({
    buster: "v1",
    timestamp: Date.now(),
    clientState: {
      mutations: [],
      queries: [
        {
          queryKey: ["/schools"],
          queryHash: '["/schools"]',
          state: {
            data: { schools: names.map((name, i) => ({ id: `s-${i}`, name })) },
            dataUpdateCount: 1,
            dataUpdatedAt: Date.now(),
            error: null,
            errorUpdateCount: 0,
            errorUpdatedAt: 0,
            fetchFailureCount: 0,
            fetchFailureReason: null,
            fetchMeta: null,
            isInvalidated: false,
            status: "success",
            fetchStatus: "idle",
          },
        },
      ],
    },
  })
}

function RestoringObserver({ onRender }: { onRender: (v: boolean) => void }) {
  const isRestoring = useIsRestoring()
  onRender(isRestoring)
  return <Text testID="restoring">{String(isRestoring)}</Text>
}

function SchoolsProbe() {
  const { data } = useQuery<{ schools: { id: string; name: string }[] }>({
    queryKey: ["/schools"],
    queryFn: () => Promise.reject(new Error("offline")),
    staleTime: 10 * 60 * 1000,
    retry: false,
  })
  return (
    <Text testID="schools">
      {data ? data.schools.map((s) => s.name).join(",") : "empty"}
    </Text>
  )
}

beforeEach(() => {
  mmkvQueryStorage.removeItem(STORAGE_KEYS.persistedSchoolSelectionQuery)
  jest.restoreAllMocks()
})

afterEach(() => {
  mmkvQueryStorage.removeItem(STORAGE_KEYS.persistedSchoolSelectionQuery)
})

describe("SchoolSelectionPersistenceProvider", () => {
  it("keeps plain QueryClientProvider cold starts free of MMKV reads and isRestoring double-renders", async () => {
    mmkvQueryStorage.setItem(
      STORAGE_KEYS.persistedSchoolSelectionQuery,
      makePersistedSchoolsBlob(["Université Gustave Eiffel"]),
    )
    const getItemSpy = jest.spyOn(mmkvQueryStorage, "getItem")
    const parseSpy = jest.spyOn(JSON, "parse")
    const renders: boolean[] = []
    const client = new QueryClient()

    const view = await render(
      <QueryClientProvider client={client}>
        <RestoringObserver onRender={(v) => renders.push(v)} />
      </QueryClientProvider>,
    )

    expect(view.getByTestId("restoring")).toHaveTextContent("false")
    expect(renders).toEqual([false])
    expect(getItemSpy).not.toHaveBeenCalled()
    expect(parseSpy).not.toHaveBeenCalled()
    client.clear()
  })

  it("restores offline schools when onboarding mounts and skips re-parsing on re-entry", async () => {
    mmkvQueryStorage.setItem(
      STORAGE_KEYS.persistedSchoolSelectionQuery,
      makePersistedSchoolsBlob(["Université Gustave Eiffel", "Sorbonne"]),
    )
    const getItemSpy = jest.spyOn(mmkvQueryStorage, "getItem")
    const client = new QueryClient({
      defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
    })

    const firstMount = await render(
      <QueryClientProvider client={client}>
        <SchoolSelectionPersistenceProvider>
          <SchoolsProbe />
        </SchoolSelectionPersistenceProvider>
      </QueryClientProvider>,
    )

    await waitFor(() =>
      expect(firstMount.getByTestId("schools")).toHaveTextContent(
        "Université Gustave Eiffel,Sorbonne",
      ),
    )
    expect(getItemSpy).toHaveBeenCalledTimes(1)
    await firstMount.unmount()

    // Re-entering onboarding in the same process does not re-read MMKV or flash isRestoring.
    const secondRenders: boolean[] = []
    const secondMount = await render(
      <QueryClientProvider client={client}>
        <SchoolSelectionPersistenceProvider>
          <RestoringObserver onRender={(v) => secondRenders.push(v)} />
          <SchoolsProbe />
        </SchoolSelectionPersistenceProvider>
      </QueryClientProvider>,
    )

    expect(secondRenders).toEqual([false])
    expect(secondMount.getByTestId("schools")).toHaveTextContent(
      "Université Gustave Eiffel,Sorbonne",
    )
    expect(getItemSpy).toHaveBeenCalledTimes(1)
    await secondMount.unmount()
    client.clear()
  })

  it("persists school query updates while onboarding is mounted", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
    })

    const view = await render(
      <QueryClientProvider client={client}>
        <SchoolSelectionPersistenceProvider>
          <RestoringObserver onRender={() => undefined} />
        </SchoolSelectionPersistenceProvider>
      </QueryClientProvider>,
    )

    try {
      await waitFor(() =>
        expect(view.getByTestId("restoring")).toHaveTextContent("false"),
      )

      jest.useFakeTimers()
      client.setQueryData(["/schools"], {
        schools: [{ id: "upem", name: "Université Gustave Eiffel" }],
      })
      jest.advanceTimersByTime(1100)

      const persisted = mmkvQueryStorage.getItem(
        STORAGE_KEYS.persistedSchoolSelectionQuery,
      )
      expect(persisted).toContain("Université Gustave Eiffel")
    } finally {
      jest.useRealTimers()
      await view.unmount()
      client.clear()
    }
  })
})
