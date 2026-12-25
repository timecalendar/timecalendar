import Box from "@mui/material/Box"
import FormControlLabel from "@mui/material/FormControlLabel"
import Radio from "@mui/material/Radio"
import RadioGroup from "@mui/material/RadioGroup"
import Typography from "@mui/material/Typography"
import { Fragment, type ReactNode, useId } from "react"

export type ChoiceRowsProps<Value extends string> = {
  value: Value
  onChange: (value: Value) => void
  /** `hint` is a quiet line under the answer, or several: `strong` stands out in it. */
  choices: readonly {
    value: Value
    label: string
    hint?: string | readonly ReactNode[]
  }[]
  /** The id of the text that names the group. */
  labelledBy: string
  /** Puts the focus on the answer that is picked. */
  autoFocus?: boolean
  /** Radios do not submit their form on Enter in every browser. Not for a key held down. */
  onEnter: () => void
}

/** The height of the line of an answer. */
const LABEL_LINE = "1.4rem"
/** The height of a small radio: its circle grows with the text, its padding not. */
const RADIO = "(1.25rem + 18px)"

/** One answer among a few, each on a row that is the target as a whole. */
export const ChoiceRows = <Value extends string>({
  value,
  onChange,
  choices,
  labelledBy,
  autoFocus = false,
  onEnter,
}: ChoiceRowsProps<Value>) => {
  const name = useId()
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      name={name}
      value={value}
      onChange={(_, next) => onChange(next as Value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        if (!event.repeat) onEnter()
      }}
      // Room for the focus ring of the first row, where the parent cuts it.
      sx={{ gap: 2, pt: 1 }}
    >
      {choices.map((choice) => (
        <FormControlLabel
          key={choice.value}
          value={choice.value}
          control={
            <Radio
              autoFocus={autoFocus && choice.value === value}
              size="small"
              slotProps={{
                input: {
                  "aria-describedby": choice.hint
                    ? `${name}-${choice.value}`
                    : undefined,
                  "aria-label": choice.label,
                },
              }}
            />
          }
          label={
            <Box component="span" sx={{ display: "block", minWidth: 0 }}>
              <Typography
                component="span"
                sx={{
                  display: "block",
                  fontWeight: 600,
                  lineHeight: LABEL_LINE,
                }}
              >
                {choice.label}
              </Typography>
              {choice.hint && (
                <Typography
                  id={`${name}-${choice.value}`}
                  component="span"
                  variant="body2"
                  sx={{
                    display: "block",
                    color: "text.secondary",
                    fontSize: "0.8125rem",
                    "& strong": { color: "text.primary", fontWeight: 500 },
                  }}
                >
                  {[choice.hint].flat().map((line, row) => (
                    <Fragment key={row}>
                      {/* Read apart, also where the lines are read as one text. */}
                      {row > 0 && " "}
                      <Box component="span" sx={{ display: "block" }}>
                        {line}
                      </Box>
                    </Fragment>
                  ))}
                </Typography>
              )}
            </Box>
          }
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              m: 0,
              gap: 2,
              pl: 2,
              pr: 3,
              py: 3,
              alignItems: "flex-start",
              border: `1px solid ${palette.border.control}`,
              borderRadius: `${theme.design.radius.md}px`,
              "&:hover": { borderColor: palette.fg.muted },
              "&:has(:checked)": {
                // Ink, not the accent: a red line would read as a warning.
                borderColor: palette.fg.default,
                boxShadow: `inset 0 0 0 1px ${palette.fg.default}`,
                backgroundColor: palette.bg.quiet,
              },
              "&:has(:focus-visible)": {
                outline: `${theme.design.focusRing.width}px solid ${palette.border.focus}`,
                outlineOffset: theme.design.focusRing.offset,
              },
              "& .MuiRadio-root, & .MuiRadio-root:hover": {
                backgroundColor: "transparent",
              },
              // The row has the ring.
              "& .MuiRadio-root.Mui-focusVisible .MuiSvgIcon-root": {
                outline: "none",
              },
              // In the middle of the answer, also when it has lines under it.
              "& .MuiRadio-root": {
                my: `calc((${LABEL_LINE} - ${RADIO}) / 2)`,
              },
              "& .MuiRadio-root.Mui-checked": { color: palette.fg.default },
            }
          }}
        />
      ))}
    </RadioGroup>
  )
}
