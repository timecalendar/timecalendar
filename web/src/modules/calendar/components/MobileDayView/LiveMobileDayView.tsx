import { useNow } from "../../business/useNow"
import { MobileDayView, type MobileDayViewProps } from "./MobileDayView"

export type LiveMobileDayViewProps = Omit<MobileDayViewProps, "now">

/** Mobile day view subscribed to the live 30 s clock. */
export function LiveMobileDayView(props: LiveMobileDayViewProps) {
  const now = useNow()
  return <MobileDayView {...props} now={now} />
}
