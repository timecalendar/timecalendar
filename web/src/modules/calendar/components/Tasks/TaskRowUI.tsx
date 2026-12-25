import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Checkbox from "@mui/material/Checkbox"
import IconButton from "@mui/material/IconButton"
import Typography from "@mui/material/Typography"
import { useId, type ReactNode, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { shortText } from "./shortText"

export type TaskRowUIProps = {
  text: string
  done: boolean
  onToggle: (done: boolean) => void
  onEdit: () => void
  onRemove: () => void
  editRef?: Ref<HTMLButtonElement>
  /** Takes the place of the text while the student changes it. */
  form?: ReactNode
  /** Under the text. */
  detail?: ReactNode
  /** Before the button that deletes it. */
  actions?: ReactNode
}

/** One task: tick it, click its text to change it, delete it. */
export function TaskRowUI({
  text,
  done,
  onToggle,
  onEdit,
  onRemove,
  editRef,
  form,
  detail,
  actions,
}: TaskRowUIProps) {
  const { t } = useTranslation("calendar")
  const textId = useId()
  const name = shortText(text)
  return (
    <Box component="li" sx={{ display: "flex", alignItems: "flex-start" }}>
      <Checkbox
        checked={done}
        onChange={(event) => onToggle(event.target.checked)}
        size="small"
        slotProps={{
          input: form ? { "aria-label": name } : { "aria-labelledby": textId },
        }}
        sx={{ ml: -1.5, flexShrink: 0 }}
      />
      <Box sx={{ flex: 1, minWidth: 0, py: 1.5 }}>
        {form ?? (
          <ButtonBase
            ref={editRef}
            onClick={onEdit}
            aria-label={t("tasks.edit", { text: name })}
            sx={{
              display: "block",
              width: "100%",
              px: 1,
              py: 0.5,
              borderRadius: "6px",
              textAlign: "start",
              "&:hover": { bgcolor: "bg.sunken" },
            }}
          >
            <Typography
              id={textId}
              component="span"
              variant="body2"
              sx={{
                display: "block",
                overflowWrap: "anywhere",
                whiteSpace: "pre-wrap",
                color: done ? "text.secondary" : "text.primary",
                textDecoration: done ? "line-through" : "none",
              }}
            >
              {text}
            </Typography>
          </ButtonBase>
        )}
        {detail && <Box sx={{ px: 1 }}>{detail}</Box>}
      </Box>
      {!form && (
        <Box sx={{ display: "flex", flexShrink: 0, py: 1 }}>
          {actions}
          <IconButton
            size="small"
            color="error"
            aria-label={t("tasks.remove", { text: name })}
            onClick={onRemove}
          >
            <DeleteOutlineRounded fontSize="small" />
          </IconButton>
        </Box>
      )}
    </Box>
  )
}
