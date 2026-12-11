import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import InputAdornment from "@mui/material/InputAdornment"
import TextField from "@mui/material/TextField"
import { visuallyHidden } from "@mui/utils"
import { useTranslation } from "react-i18next"

type SchoolSearchFieldUIProps = {
  value: string
  onChange: (value: string) => void
}

export function SchoolSearchFieldUI({
  value,
  onChange,
}: SchoolSearchFieldUIProps) {
  const { t } = useTranslation("school")
  return (
    <Box sx={{ width: "100%", maxWidth: 480 }}>
      <Box component="label" htmlFor="school-search" sx={visuallyHidden}>
        {t("directory.search.label")}
      </Box>
      <TextField
        id="school-search"
        type="search"
        placeholder={t("directory.search.placeholder")}
        fullWidth
        value={value}
        onChange={(event) => onChange(event.target.value)}
        slotProps={{
          htmlInput: {
            "aria-label": t("directory.search.inputLabel"),
          },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded aria-hidden />
              </InputAdornment>
            ),
            sx: (theme) => ({
              minHeight: 56,
              fontSize: "1.0625rem",
              borderRadius: `${theme.design.radius.lg}px`,
              boxShadow: (theme.vars ?? theme).palette.elevation.sm,
            }),
          },
        }}
      />
    </Box>
  )
}
