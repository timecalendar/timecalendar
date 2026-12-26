import MenuItem from "@mui/material/MenuItem"
import { useTheme, type Theme } from "@mui/material/styles"
import TextField from "@mui/material/TextField"
import useMediaQuery from "@mui/material/useMediaQuery"
import type { RepeatChoice, RepeatForm } from "@timecalendar/client-core/events"
import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import { lineText } from "../../../business/repeatFormWords"
import { RepeatOptionUI } from "./RepeatOptionUI"
import {
  choiceOfOption,
  type RepeatOption,
  useRepeatOptions,
} from "./useRepeatOptions"

/** A page of the sheet, in place of the form. */
export type RepeatPage = "choices" | "custom"

export type RepeatChoiceFieldProps = {
  form: RepeatForm
  onChange: (choice: RepeatChoice | null) => void
  onOpenPage: (page: RepeatPage) => void
  isMenuOpen: boolean
  onOpenMenu: (isOpen: boolean) => void
  selectRef: Ref<{ focus: () => void }>
  /** The ids of what is said under it. */
  describedBy: string
  hasError: boolean
}

/** Under its field, and as wide. */
const MENU = {
  anchorOrigin: { vertical: "bottom", horizontal: "center" },
  transformOrigin: { vertical: "top", horizontal: "center" },
  slotProps: { paper: { sx: { mt: 1 } } },
} as const

/** A `Divider` would be one more answer, without a name, for a screen reader. */
const afterLine = (theme: Theme) => ({
  position: "relative",
  mt: "13px",
  "&::before": {
    content: '""',
    position: "absolute",
    insetInline: 0,
    top: "-7px",
    borderTop: `1px solid ${(theme.vars ?? theme).palette.border.strong}`,
    pointerEvents: "none",
  },
})

/** "Répéter": a menu, or a page of the sheet on a phone. */
export function RepeatChoiceField({
  form: { choice, day, rule },
  onChange,
  onOpenPage,
  isMenuOpen,
  onOpenMenu,
  selectRef,
  describedBy,
  hasError,
}: RepeatChoiceFieldProps) {
  const { t, i18n } = useTranslation("repeat")
  const { t: calendar } = useTranslation("calendar")
  const theme = useTheme()
  const isPhone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  const { options, picked } = useRepeatOptions(choice, day)
  const shown = rule
    ? lineText(t, calendar, i18n.language, rule)
    : (options.find(({ value }) => value === picked)?.label ?? "")

  return (
    <TextField
      select
      fullWidth
      size="small"
      label={t("label")}
      value={picked}
      error={hasError}
      onChange={(event) => {
        const value = event.target.value as RepeatOption["value"]
        // A menu that closes still takes clicks for a moment. The letters that are typed on
        // the field need no menu.
        const isTooLate = !isMenuOpen && event.type === "click"
        if (value !== "custom" && !isTooLate) onChange(choiceOfOption(value))
      }}
      inputRef={selectRef}
      slotProps={{
        select: {
          MenuProps: MENU,
          renderValue: () => shown,
          SelectDisplayProps: {
            "aria-describedby": describedBy,
            "aria-invalid": hasError,
            ...(isPhone && { "aria-haspopup": "dialog" }),
          },
          open: isMenuOpen && !isPhone,
          onOpen: () => (isPhone ? onOpenPage("choices") : onOpenMenu(true)),
          onClose: () => onOpenMenu(false),
        },
      }}
      // A rule with several days takes two lines instead of being cut.
      sx={{ "& .MuiSelect-select.MuiSelect-select": { whiteSpace: "normal" } }}
    >
      {options.map((option) => (
        <MenuItem
          key={option.value}
          value={option.value}
          // Also when it is picked already, which is no change for the menu.
          {...(option.value === "custom" && {
            onClick: () => isMenuOpen && onOpenPage("custom"),
            sx: afterLine,
          })}
        >
          <RepeatOptionUI option={option} isPicked={option.value === picked} />
        </MenuItem>
      ))}
    </TextField>
  )
}
