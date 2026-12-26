import {
  readTriedRepeat,
  type RepeatChoice,
  type RepeatForm,
  type RepeatValues,
} from "@timecalendar/client-core/events"
import type { SheetPage } from "../useSeriesQuestion"
import { CustomRepeatPage } from "./CustomRepeatPage"
import { RepeatChoicesPage } from "./RepeatChoicesPage"
import type { RepeatPage } from "./RepeatChoiceField"
import { RepeatPageActions } from "./RepeatPageActions"
import { RepeatPageTitle } from "./RepeatPageTitle"

export type RepeatPageOptions = {
  page: RepeatPage
  onOpenPage: (page: RepeatPage | null) => void
  form: Pick<RepeatForm, "choice" | "day">
  /** What the form would say with this choice, with the end that is picked or another. */
  read: (values: RepeatValues) => RepeatForm
  onChange: (choice: RepeatChoice | null) => void
  formId: string
}

/** A page of "Répéter", over the form in the same sheet. */
export function repeatPageOf({
  page,
  onOpenPage,
  form: { choice, day },
  read,
  onChange,
  formId,
}: RepeatPageOptions): SheetPage {
  const leave = () => onOpenPage(null)
  const pick = (picked: RepeatChoice | null) => {
    onChange(picked)
    leave()
  }
  return {
    title: <RepeatPageTitle page={page} />,
    children:
      page === "custom" ? (
        <CustomRepeatPage
          formId={formId}
          choice={choice}
          day={day}
          readChoice={(choice) => readTriedRepeat(read, { choice })}
          onApply={pick}
        />
      ) : (
        <RepeatChoicesPage
          choice={choice}
          day={day}
          onPick={pick}
          onCustom={() => onOpenPage("custom")}
        />
      ),
    actions: (
      <RepeatPageActions
        applies={page === "custom" ? formId : null}
        onCancel={leave}
      />
    ),
    onBack: leave,
  }
}
