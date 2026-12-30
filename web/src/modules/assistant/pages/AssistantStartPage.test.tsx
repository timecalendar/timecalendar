import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useParams,
} from "@tanstack/react-router"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PUBLIC_ENV_GLOBAL } from "@/lib/env"
import { Route as AssistantRoute } from "@/app/assistants/$assistantName/index"
import SelectAssistant from "@/modules/assistant/components/select/SelectAssistant"
import { useAssistantStore } from "@/modules/assistant/store/assistantStore"
import { parseAssistantSearchString } from "@/modules/assistant/types/AssistantStartParams"
import { server } from "@/test/msw"
import { renderWithProviders } from "@/test/render"
import AssistantPage from "./AssistantPage"
import AssistantStartPage from "./AssistantStartPage"
import AssistantStepPage from "./AssistantStepPage"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const API_URL = "http://api.test"

const schoolDto = {
  id: "school-1",
  code: "insa-lyon",
  name: "INSA Lyon",
  siteUrl: "https://example.com",
  imageUrl: "",
  intranetUrl: null,
  visible: true,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
  assistant: {
    slug: "ade",
    requireIntranetAccess: false,
    requireCalendarName: false,
    isNative: false,
  },
  exportGuide: {
    providerSlug: "ade",
    requireProgramme: false,
    requireConnect: false,
    catalogueVersion: "v1",
  },
  fallbackAssistant: {
    slug: "generic",
    requireIntranetAccess: false,
    requireCalendarName: false,
    isNative: false,
  },
}

/** What both assistant routes open. */
const Opened = () => {
  const { assistantName = "", step } = useParams({ strict: false })
  return step === undefined ? (
    <AssistantPage assistantName={assistantName} />
  ) : (
    <AssistantStepPage assistantName={assistantName} step={step} />
  )
}

/** The assistant routes the start page navigates between, in memory. */
const renderAssistant = (url: string) => {
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/assistants",
        component: () => (
          <AssistantStartPage
            params={parseAssistantSearchString(url.split("?")[1] ?? "")}
          />
        ),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/assistants/select",
        component: SelectAssistant,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/assistants/$assistantName",
        // The real choice between the question and the first step.
        beforeLoad: (context) => {
          AssistantRoute.options.beforeLoad?.(context as never)
        },
        component: Opened,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/assistants/$assistantName/steps/$step",
        component: Opened,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/assistants/end",
        component: () => <h1>Assistant terminé</h1>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  renderWithProviders(<RouterProvider router={router} />)
  return router
}

const expectPath = (
  router: ReturnType<typeof renderAssistant>,
  pathname: string,
) => waitFor(() => expect(router.state.location.pathname).toBe(pathname))

describe("assistant flow", () => {
  beforeEach(() => {
    window[PUBLIC_ENV_GLOBAL] = { NEXT_PUBLIC_BACKEND_URL: API_URL }
    localStorage.clear()
    useAssistantStore.setState({
      school: undefined,
      schoolName: undefined,
      gradeName: undefined,
    })
  })

  afterEach(() => {
    delete window[PUBLIC_ENV_GLOBAL]
    vi.restoreAllMocks()
  })

  it("opens the school's assistant and remembers the school", async () => {
    server.use(
      http.get(`${API_URL}/schools/:schoolId`, ({ params }) =>
        params.schoolId === "school-1"
          ? HttpResponse.json(schoolDto)
          : new HttpResponse(null, { status: 404 }),
      ),
    )

    const router = renderAssistant("/assistants?schoolId=school-1")

    expect(
      await screen.findByRole("heading", {
        name: /Quel écran ressemble au vôtre/,
      }),
    ).toBeVisible()
    await userEvent.click(
      screen.getByRole("button", { name: /Cases à cocher à gauche/ }),
    )
    await expectPath(router, "/assistants/ade-share/steps/0")
    expect(useAssistantStore.getState().school).toEqual({
      id: "school-1",
      name: "INSA Lyon",
    })

    // The wrong picture: Back returns to the question.
    await userEvent.click(await screen.findByRole("button", { name: "Retour" }))
    await userEvent.click(
      await screen.findByRole("button", { name: /Dossiers à gauche/ }),
    )
    await expectPath(router, "/assistants/ade-export/steps/0")
  })

  it("goes from the first question of a school to the list of software", async () => {
    server.use(
      http.get(`${API_URL}/schools/:schoolId`, () =>
        HttpResponse.json(schoolDto),
      ),
    )
    const router = renderAssistant("/assistants?schoolId=school-1")
    await screen.findByRole("heading", {
      name: /Quel écran ressemble au vôtre/,
    })

    await userEvent.click(screen.getByRole("button", { name: "Retour" }))

    await expectPath(router, "/assistants/select")
  })

  it("goes back from the question to the list of software", async () => {
    const router = renderAssistant("/assistants?assistant=select")
    await userEvent.click(await screen.findByRole("link", { name: /ADE/ }))
    await screen.findByRole("heading", {
      name: /Quel écran ressemble au vôtre/,
    })

    await userEvent.click(screen.getByRole("button", { name: "Retour" }))

    await expectPath(router, "/assistants/select")
  })

  it("asks nothing when the server knows the screen of the school", async () => {
    server.use(
      http.get(`${API_URL}/schools/:schoolId`, () =>
        HttpResponse.json({
          ...schoolDto,
          exportGuide: { ...schoolDto.exportGuide, providerSlug: "ade-export" },
        }),
      ),
    )

    const router = renderAssistant("/assistants?schoolId=school-1")

    await expectPath(router, "/assistants/ade-export/steps/0")

    // The server can be wrong: the student can still say so.
    await userEvent.click(
      await screen.findByRole("button", { name: "Mon écran est différent" }),
    )
    expect(
      await screen.findByRole("button", { name: /Cases à cocher à gauche/ }),
    ).toBeVisible()
  })

  it("can change of screen from an old address too", async () => {
    const router = renderAssistant("/assistants/celcat/steps/1")
    await userEvent.click(
      await screen.findByRole("button", { name: "Mon écran est différent" }),
    )
    await expectPath(router, "/assistants/celcat")
  })

  it("opens the school's fallback assistant when the app asks for it", async () => {
    server.use(
      http.get(`${API_URL}/schools/:schoolId`, () =>
        HttpResponse.json(schoolDto),
      ),
    )

    const router = renderAssistant(
      "/assistants?schoolId=school-1&fallback=true",
    )

    await expectPath(router, "/assistants/generic/steps/0")
  })

  it("opens the chosen assistant for a school the student typed", async () => {
    const router = renderAssistant(
      "/assistants?schoolName=Mon%20%C3%A9cole&gradeName=L3&assistant=select",
    )

    expect(
      await screen.findByRole("heading", {
        name: /Sélectionnez le logiciel/,
      }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe("/assistants/select")
    const { school, schoolName, gradeName } = useAssistantStore.getState()
    expect({ school, schoolName, gradeName }).toEqual({
      school: undefined,
      schoolName: "Mon école",
      gradeName: "L3",
    })
  })

  it("shows a retry state when the school cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    server.use(
      http.get(
        `${API_URL}/schools/:schoolId`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    )

    renderAssistant("/assistants?schoolId=school-1")

    expect(
      await screen.findByRole("button", { name: "Réessayer" }),
    ).toBeVisible()
  })

  it("hands over to the app's iCal form from the software picker", async () => {
    const postMessage = vi.fn()
    Object.assign(window, { NativeApp: { postMessage } })
    renderAssistant("/assistants?assistant=select")

    await userEvent.click(
      await screen.findByRole("button", { name: "Ajouter une URL ICal" }),
    )

    expect(
      await screen.findByRole("heading", { name: "Assistant terminé" }),
    ).toBeVisible()
    expect(postMessage).toHaveBeenCalledWith(
      JSON.stringify({ name: "assistantEnded" }),
    )
    Reflect.deleteProperty(window, "NativeApp")
  })
})
