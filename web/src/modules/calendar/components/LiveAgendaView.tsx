import { useNow } from "../business/useNow"
import { AgendaViewUI, type AgendaViewUIProps } from "./AgendaViewUI"

export type LiveAgendaViewProps = Omit<AgendaViewUIProps, "now">

/** Agenda view subscribed to the live 30 s clock. */
export function LiveAgendaView(props: LiveAgendaViewProps) {
  const now = useNow()
  return <AgendaViewUI {...props} now={now} />
}
