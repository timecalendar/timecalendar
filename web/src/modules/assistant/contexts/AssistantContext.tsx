import {
  CalendarsApi,
  type SchoolForList,
  SchoolsApi,
} from "@timecalendar/api-client"
import { useNavigate } from "@tanstack/react-router"
import { createContext, type ReactNode, useEffect, useState } from "react"
import { createApiInstance } from "@/lib/api"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import ErrorDialog from "@/modules/shared/components/ErrorDialog"
import LoadingDialog from "@/modules/shared/components/LoadingDialog"
import { getApiErrorMessage } from "@/modules/shared/helpers/error-message"
import { postNativeMessage } from "@/modules/shared/helpers/post-native-message"
import useLoading from "@/modules/shared/hooks/useLoading"

type Context = {
  school: SchoolForList | undefined
  initAssistant: (params: AssistantStartParams) => Promise<string>
  createCalendar: (url: string) => Promise<void>
  requestFallbackAssistant: () => void
  endAssistant: () => void
}

type ProviderState = {
  school: SchoolForList | undefined
  schoolName: string | undefined
  gradeName: string | undefined
}

export const AssistantContext = createContext<Context>({} as Context)

const LOCAL_STORAGE_KEY = "AssistantContextData"

const emptyState: ProviderState = {
  school: undefined,
  schoolName: undefined,
  gradeName: undefined,
}

// The assistant survives the WebView reloading a step: its state lives in
// localStorage. The routes render client-only, so this runs in the browser.
const getInitialState = (): ProviderState => {
  try {
    const state = localStorage.getItem(LOCAL_STORAGE_KEY)
    return state ? (JSON.parse(state) as ProviderState) : emptyState
  } catch {
    return emptyState
  }
}

export const AssistantContextProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const navigate = useNavigate()
  const [data, setData] = useState(getInitialState)
  const [error, setError] = useState<string>()

  const initAssistant = async ({
    schoolId,
    fallback,
    gradeName,
    schoolName,
    assistant,
  }: AssistantStartParams) => {
    if (schoolId) {
      const { data: fetchedSchool } =
        await createApiInstance(SchoolsApi).findSchool(schoolId)
      setData({
        school: fetchedSchool,
        schoolName: undefined,
        gradeName: undefined,
      })

      return fallback && fetchedSchool.fallbackAssistant
        ? fetchedSchool.fallbackAssistant.slug
        : fetchedSchool.assistant.slug
    }

    setData({ school: undefined, schoolName, gradeName })

    return assistant ?? "generic"
  }

  const [loading, createCalendar] = useLoading(async (url: string) => {
    try {
      const { data: created } = await createApiInstance(
        CalendarsApi,
      ).createCalendar({
        schoolId: data.school ? data.school.id : undefined,
        schoolName: data.schoolName,
        name: data.gradeName || "TimeCalendar",
        url,
        customData: null,
      })

      postNativeMessage({
        name: "calendarCreated",
        payload: { token: created.token },
      })
      await navigate({ to: "/assistants/end" })
    } catch (err: unknown) {
      setError(getApiErrorMessage(err))
    }
  })

  const requestFallbackAssistant = () =>
    postNativeMessage({ name: "fallbackRequested" })

  const endAssistant = () => {
    postNativeMessage({ name: "assistantEnded" })
    void navigate({ to: "/assistants/end" })
  }

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data))
    } catch {
      // Storage disabled: the assistant still works for this page view.
    }
  }, [data])

  return (
    <AssistantContext.Provider
      value={{
        school: data.school,
        initAssistant,
        createCalendar,
        requestFallbackAssistant,
        endAssistant,
      }}
    >
      {children}
      <LoadingDialog text="Importation en cours..." open={loading} />
      <ErrorDialog
        title="Erreur d'importation"
        text={
          <>
            Aïe, nous n&apos;avons pas réussi à importer votre emploi du temps.
            Vérifiez vos groupes et réessayez. Si le problème persiste, vous
            pouvez essayer d&apos;importer votre calendrier ICal.
          </>
        }
        onClose={() => setError(undefined)}
        open={Boolean(error)}
      />
    </AssistantContext.Provider>
  )
}
