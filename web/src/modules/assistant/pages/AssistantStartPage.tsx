import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import AssistantStart from "@/modules/assistant/components/start/AssistantStart"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import PageCircularProgress from "@/modules/shared/components/PageCircularProgress"

/** The WebView's entry point: opens the right assistant for the app's query string. */
const AssistantStartPage = ({ params }: { params: AssistantStartParams }) => (
  <SuspenseErrorBoundary
    fallback={<PageCircularProgress />}
    errorTitle="Impossible d'ouvrir l'assistant"
  >
    <AssistantStart params={params} />
  </SuspenseErrorBoundary>
)

export default AssistantStartPage
