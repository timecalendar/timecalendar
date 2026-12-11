import { formatDistanceToNowStrict } from "date-fns"
import { fr } from "date-fns/locale"

/** "Mis à jour il y a 5 minutes" for an ISO instant; null when invalid. */
export const formatUpdatedAt = (updatedAt: string, now: Date) => {
  const date = new Date(updatedAt)
  if (Number.isNaN(date.getTime())) return null
  if (now.getTime() - date.getTime() < 60_000) return "Mis à jour à l’instant"
  return `Mis à jour il y a ${formatDistanceToNowStrict(date, { locale: fr })}`
}
