import MenuItem from "@mui/material/MenuItem"
import MenuList from "@mui/material/MenuList"
import type { Day, RepeatChoice } from "@timecalendar/client-core/events"
import { useTranslation } from "react-i18next"
import { RepeatOptionUI } from "./RepeatOptionUI"
import { choiceOfOption, useRepeatOptions } from "./useRepeatOptions"

export type RepeatChoicesPageProps = {
  choice: RepeatChoice | null
  /** The day that the choices name. */
  day: Day
  onPick: (choice: RepeatChoice | null) => void
  onCustom: () => void
}

/** The lines of "Répéter" on a phone, where one press picks one. */
export function RepeatChoicesPage({
  choice,
  day,
  onPick,
  onCustom,
}: RepeatChoicesPageProps) {
  const { t } = useTranslation("repeat")
  const { options, picked } = useRepeatOptions(choice, day)
  return (
    <MenuList
      role="listbox"
      aria-label={t("label")}
      autoFocusItem
      // Its texts are under the title, and the tint of a line goes around them.
      sx={{ mx: -3.5, py: 0 }}
    >
      {options.map((option) => {
        const { value } = option
        return (
          <MenuItem
            key={value}
            role="option"
            selected={value === picked}
            aria-selected={value === picked}
            onClick={() =>
              value === "custom" ? onCustom() : onPick(choiceOfOption(value))
            }
            sx={{
              mx: 0,
              px: 3.5,
              minHeight: "3rem",
              whiteSpace: "normal",
              ...(value === "custom" && {
                borderTop: "1px solid",
                borderColor: "border.default",
                borderRadius: 0,
              }),
            }}
          >
            <RepeatOptionUI option={option} isPicked={value === picked} />
          </MenuItem>
        )
      })}
    </MenuList>
  )
}
