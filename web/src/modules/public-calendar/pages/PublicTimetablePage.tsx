import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { PublicTimetableContent } from "../components/PublicTimetable/PublicTimetableContent"
import { PublicTimetableSkeletonUI } from "../components/PublicTimetableStates/PublicTimetableSkeletonUI"

/** `/c/<token>`: a read-only shared timetable. */
export function PublicTimetablePage({ token }: { token: string }) {
  return (
    <SuspenseErrorBoundary
      fallback={<PublicTimetableSkeletonUI />}
      errorTitle="Impossible de charger cet emploi du temps"
      errorDescription="Le service est momentanément indisponible, ou votre connexion est interrompue. Réessayez dans un instant."
      resetKeys={[token]}
    >
      <PublicTimetableContent token={token} />
    </SuspenseErrorBoundary>
  )
}
