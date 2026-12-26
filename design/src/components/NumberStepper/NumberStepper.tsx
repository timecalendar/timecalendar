import AddRounded from "@mui/icons-material/AddRounded"
import RemoveRounded from "@mui/icons-material/RemoveRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import TextField from "@mui/material/TextField"
import { useId, useState, type KeyboardEvent, type MouseEvent } from "react"
import { useTranslation } from "react-i18next"
import { unseen } from "../unseen"

export type NumberStepperProps = {
  value: number
  /** Always a whole number between `min` and `max`. */
  onChange: (value: number) => void
  min: number
  max: number
  /** The word after a number: "fois", or "time" for 1 and "times" for 2. */
  unit?: (value: number) => string
  "aria-label"?: string
  "aria-labelledby"?: string
  "aria-describedby"?: string | undefined
}

/** How far each key goes, as in the number field of the browser. */
const STEPS: Partial<Record<string, number>> = {
  ArrowUp: 1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
}

/**
 * A small whole number, typed, or changed one by one with the buttons on its
 * sides. The arrows of `type="number"` are too small for a finger, and phones do
 * not have them. It is a text field for a screen reader, since VoiceOver does not
 * type in the role "spinbutton": the new number is said when it is not typed.
 */
export const NumberStepper = ({
  value,
  onChange,
  min,
  max,
  unit: unitOf,
  "aria-label": name,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
}: NumberStepperProps) => {
  const { t } = useTranslation("design")
  const unitId = useId()
  /** What is typed while it is no number yet: "" or "0". */
  const [draft, setDraft] = useState<string | null>(null)
  const [said, setSaid] = useState("")
  const shown = draft ?? String(value)
  const unit = unitOf?.(value)

  const goTo = (next: number) => {
    const kept = Math.min(max, Math.max(min, next))
    setDraft(null)
    // With the word of the new number: "1 time" after "2 times".
    setSaid(unitOf ? `${kept} ${unitOf(kept)}` : String(kept))
    if (kept !== value) onChange(kept)
  }

  const type = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 6)
    const typed = Math.min(max, Number(digits))
    setSaid("")
    if (typed < min) return setDraft(digits)
    setDraft(null)
    if (typed !== value) onChange(typed)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key]
    if (step !== undefined) {
      event.preventDefault()
      goTo(value + step)
    } else if (event.key === "Enter" && draft !== null) {
      // An empty field would be saved as a number that nobody sees.
      event.preventDefault()
      setDraft(null)
    }
  }

  const button = (step: -1 | 1) => (
    <IconButton
      aria-label={t(step < 0 ? "stepper.decrease" : "stepper.increase")}
      // The keyboard has its arrows, and the focus stays where it is.
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => goTo(value + step)}
      disabled={step < 0 ? value <= min : value >= max}
      sx={(theme) => ({
        flexShrink: 0,
        alignSelf: "stretch",
        width: theme.design.control.height.md,
        borderRadius: 0,
        [step < 0 ? "borderInlineEnd" : "borderInlineStart"]:
          `1px solid ${(theme.vars ?? theme).palette.border.default}`,
        // Its line stays when the button cannot go further: only its icon fades.
        "&.Mui-disabled": { opacity: 1, "& > svg": { opacity: 0.35 } },
      })}
    >
      {step < 0 ? (
        <RemoveRounded fontSize="small" />
      ) : (
        <AddRounded fontSize="small" />
      )}
    </IconButton>
  )

  return (
    <Box sx={{ position: "relative" }}>
      <TextField
        size="small"
        fullWidth
        value={shown}
        onChange={(event) => type(event.target.value)}
        // The next digit takes the place of the number.
        onFocus={(event) => (event.target as HTMLInputElement).select()}
        onBlur={() => {
          setDraft(null)
          setSaid("")
        }}
        onKeyDown={onKeyDown}
        slotProps={{
          input: {
            startAdornment: button(-1),
            endAdornment: (
              <>
                {unit && (
                  <Box
                    component="span"
                    id={unitId}
                    aria-hidden
                    // A click on it goes to the field.
                    sx={{ pl: "0.3em", pointerEvents: "none" }}
                  >
                    {unit}
                  </Box>
                )}
                {/* As much room as on the other side of the number. */}
                <Box component="span" sx={{ mr: "auto" }} />
                {button(1)}
              </>
            ),
            sx: {
              // The grounds of the buttons end with the corners of the field.
              px: 0,
              overflow: "hidden",
              "& .MuiOutlinedInput-notchedOutline": { zIndex: 1 },
              "& input": {
                px: 0,
                ml: "auto",
                flexShrink: 0,
                // As wide as its digits, which the word follows.
                width: `${Math.max(1, shown.length) + 0.3}ch`,
                textAlign: unit ? "end" : "center",
                fontVariantNumeric: "tabular-nums",
              },
            },
          },
          htmlInput: {
            inputMode: "numeric",
            autoComplete: "off",
            "aria-roledescription": t("stepper.field"),
            "aria-label": name,
            "aria-labelledby": labelledBy,
            "aria-describedby":
              [unit && unitId, describedBy].filter(Boolean).join(" ") ||
              undefined,
            // A click would put the caret in the number.
            onMouseDown: (event: MouseEvent<HTMLInputElement>) => {
              if (document.activeElement === event.currentTarget) return
              event.preventDefault()
              event.currentTarget.focus()
            },
          },
        }}
      />
      <Box component="span" role="status" sx={unseen}>
        {said}
      </Box>
    </Box>
  )
}
