import RepeatRounded from "@mui/icons-material/RepeatRounded"
import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import type { RepeatForm } from "@timecalendar/client-core/events"
import { Fragment } from "react"
import { Trans, useTranslation } from "react-i18next"
import { listedDates } from "../../../business/repeatFormWords"
import { summaryText } from "../../../business/repeatWords"

export type CustomRepeatSummaryUIProps = {
  form: Pick<RepeatForm, "rule" | "next" | "skips">
}

/** What the custom rule says, and the next dates that it gives. */
export function CustomRepeatSummaryUI({
  form: { rule, next, skips },
}: CustomRepeatSummaryUIProps) {
  const { t, i18n } = useTranslation("repeat")
  const { t: calendar } = useTranslation("calendar")
  const { language } = i18n
  const dates = listedDates(next, language)

  return (
    <Box
      role="status"
      sx={{
        display: "flex",
        gap: 3,
        px: 4,
        py: 3,
        borderRadius: (theme) => `${theme.design.radius.md}px`,
        bgcolor: "bg.quiet",
      }}
    >
      <Box
        aria-hidden
        sx={{
          display: "flex",
          pt: "2px",
          color: "text.secondary",
          "& > svg": { fontSize: 20 },
        }}
      >
        <RepeatRounded />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {rule && (
          <Typography sx={{ fontWeight: 600, textWrap: "balance" }}>
            {summaryText(calendar, language, rule)}
          </Typography>
        )}
        {next.length > 0 && (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            <Trans
              t={t}
              i18nKey="page.next"
              values={{ count: next.length }}
              components={{
                dates: (
                  <Box
                    component="strong"
                    sx={{ color: "text.primary", fontWeight: 500 }}
                  >
                    {dates.map((date, index) => (
                      <Fragment key={date}>
                        {index > 0 && " "}
                        {/* Goes to the next line whole, unless it is wider than one. */}
                        <Box component="span" sx={{ display: "inline-block" }}>
                          {index < dates.length - 1 ? `${date},` : date}
                        </Box>
                      </Fragment>
                    ))}
                  </Box>
                ),
              }}
            />
          </Typography>
        )}
        {skips && (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {skips.unit === "month"
              ? t("skipsMonths", { date: skips.date })
              : t("skipsYears")}
          </Typography>
        )}
      </Box>
    </Box>
  )
}
