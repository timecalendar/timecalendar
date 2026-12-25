import CloseRounded from "@mui/icons-material/CloseRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import InputBase from "@mui/material/InputBase"
import type { KeyboardEvent, Ref } from "react"
import { useTranslation } from "react-i18next"

export type SearchFieldUIProps = {
  inputRef: Ref<HTMLInputElement>
  label: string
  query: string
  onQueryChange: (query: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  listboxId: string
  expanded: boolean
  activeOptionId: string | undefined
  phone: boolean
  onClose: () => void
}

/** The palette's combobox field, and its close key or the cross of a sheet. */
export function SearchFieldUI({
  inputRef,
  label,
  query,
  onQueryChange,
  onKeyDown,
  listboxId,
  expanded,
  activeOptionId,
  phone,
  onClose,
}: SearchFieldUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        px: 4,
        borderBottom: "1px solid",
        borderColor: "divider",
        flexShrink: 0,
        // The only field of the dialog, and it has the focus from the start:
        // the text cursor says it, without a ring around the input.
        "& .MuiInputBase-root, & input": { outline: "none !important" },
      }}
    >
      <SearchRounded sx={{ color: "text.secondary" }} aria-hidden />
      <InputBase
        autoFocus
        inputRef={inputRef}
        fullWidth
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={t("search.placeholder")}
        inputProps={{
          role: "combobox",
          "aria-label": label,
          "aria-expanded": expanded,
          "aria-controls": listboxId,
          "aria-autocomplete": "list",
          "aria-activedescendant": activeOptionId,
          autoComplete: "off",
          spellCheck: false,
          enterKeyHint: "go",
          maxLength: 100,
        }}
        sx={{ py: 3, fontSize: "1rem", fontWeight: 500 }}
      />
      {phone ? (
        <IconButton
          aria-label={t("search.close")}
          onClick={onClose}
          size="small"
          sx={{ mr: -2 }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      ) : (
        <Box
          component="button"
          type="button"
          aria-label={t("search.close")}
          onClick={onClose}
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              flexShrink: 0,
              cursor: "pointer",
              px: 1.5,
              py: 0.5,
              borderRadius: "6px",
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.sunken,
              color: palette.fg.muted,
              fontFamily: theme.typography.code.fontFamily,
              fontSize: "0.75rem",
              fontWeight: 600,
            }
          }}
        >
          {t("search.closeKey")}
        </Box>
      )}
    </Box>
  )
}
