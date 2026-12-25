import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import Dialog from "@mui/material/Dialog"
import DialogActions from "@mui/material/DialogActions"
import DialogContent from "@mui/material/DialogContent"
import DialogTitle from "@mui/material/DialogTitle"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import { useTheme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import useMediaQuery from "@mui/material/useMediaQuery"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useKeyboardInset } from "./useKeyboardInset"

export type ResponsiveSheetProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** A quiet line under the title: what this page is about. */
  subtitle?: string
  children: ReactNode
  /** Optional controls placed in the header next to the close button. */
  headerActions?: ReactNode
  /** Stays visible under the scrolling body, e.g. Cancel / Confirm. */
  actions?: ReactNode
  closeLabel?: string
  /** Max width of the desktop dialog. */
  width?: number
  /** The title only names the sheet: the first thing to read is in its body. */
  quietTitle?: boolean
  /** Hides the close button and ignores backdrop clicks: the caller decides when it closes. */
  dismissDisabled?: boolean
}

/** A centred dialog from the `sm` breakpoint up, a bottom sheet on phones. */
export const ResponsiveSheet = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  headerActions,
  actions,
  closeLabel,
  width = 480,
  quietTitle = false,
  dismissDisabled = false,
}: ResponsiveSheetProps) => {
  const { t } = useTranslation("design")
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  const keyboardInset = useKeyboardInset(phone && open)
  const titleId = useId()
  const subtitleId = subtitle ? `${titleId}-subtitle` : undefined
  const handleClose = dismissDisabled ? undefined : onClose

  const content = (
    <>
      {phone && (
        <Box
          aria-hidden
          data-testid="sheet-handle"
          sx={{
            flexShrink: 0,
            width: 36,
            height: 4,
            borderRadius: 999,
            bgcolor: "border.strong",
            mx: "auto",
            mt: 2,
          }}
        />
      )}
      {/* The handle has a space of its own over it. */}
      <DialogTitle
        id={titleId}
        component="h2"
        sx={phone ? { pt: 2 } : undefined}
      >
        <Box
          component="span"
          sx={{
            flex: 1,
            minWidth: 0,
            textWrap: "balance",
            ...(quietTitle && {
              typography: "label",
              color: "text.secondary",
            }),
          }}
        >
          {title}
        </Box>
        {headerActions}
        {!dismissDisabled && (
          <IconButton
            aria-label={closeLabel ?? t("sheet.close")}
            onClick={onClose}
            size="small"
            sx={{ mr: -2 }}
          >
            <CloseRounded fontSize="small" />
          </IconButton>
        )}
      </DialogTitle>
      {subtitle && (
        <Typography
          id={subtitleId}
          variant="body2"
          sx={{ mt: -1.5, mb: 1, px: 6, color: "text.secondary" }}
        >
          {subtitle}
        </Typography>
      )}
      <DialogContent>{children}</DialogContent>
      {actions && <DialogActions>{actions}</DialogActions>}
    </>
  )

  if (phone)
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={handleClose}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-modal": true,
            "aria-labelledby": titleId,
            "aria-describedby": subtitleId,
            sx: {
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              // Over the keyboard, with its answers in view.
              bottom: keyboardInset,
              // The page behind still shows, and a form has the room it needs.
              maxHeight: `calc(100dvh - 48px - ${keyboardInset}px)`,
              paddingBottom: "env(safe-area-inset-bottom, 0px)",
            },
          },
        }}
      >
        {content}
      </Drawer>
    )

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      aria-labelledby={titleId}
      aria-describedby={subtitleId}
      fullWidth
      slotProps={{ paper: { sx: { maxWidth: width } } }}
    >
      {content}
    </Dialog>
  )
}
