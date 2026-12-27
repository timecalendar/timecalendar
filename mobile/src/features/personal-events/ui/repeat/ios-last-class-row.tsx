import type { Day } from "@timecalendar/client-core/events"
import { Keyboard } from "react-native"

import { useIosMenuRowIndent } from "@/components/chrome"
import { Icon, ListRow } from "@/design"
import { IconSize, ListGeometry, useTheme } from "@/theme"

import { lastClassText, type Reader } from "./repeat-form-words"
import type { FormRepeat } from "./use-form-repeat"

/** iPhone: under the date of the end, one press ends the event with the classes. */
export function IosLastClassRow({
  day,
  repeat: { picked, onPick },
  reader,
}: {
  day: Day
  repeat: FormRepeat
  reader: Reader
}) {
  const theme = useTheme()
  // Its words start under the names of the menus. The largest text takes the whole row.
  const indent = useIosMenuRowIndent()
  return (
    <ListRow
      testID="personal-event-repeat-end-last-class"
      label={lastClassText(day, reader)}
      action
      leading={
        indent > 0
          ? {
              element: (
                <Icon
                  ios="calendar"
                  size={IconSize.medium}
                  color={theme.onPrimarySoft}
                  scaling="text"
                />
              ),
              width: indent - ListGeometry.leadingGap,
            }
          : undefined
      }
      onPress={() => {
        Keyboard.dismiss()
        onPick({ ...picked, end: { by: "date", day } })
      }}
    />
  )
}
