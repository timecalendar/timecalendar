import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import Dialog from "@mui/material/Dialog"
import DialogActions from "@mui/material/DialogActions"
import DialogContent from "@mui/material/DialogContent"
import DialogTitle from "@mui/material/DialogTitle"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import { useTheme } from "@mui/material/styles"
import useMediaQuery from "@mui/material/useMediaQuery"
import { useId, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type ResponsiveSheetProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  /** Optional controls placed in the header next to the close button. */
  headerActions?: ReactNode
  /** Stays visible under the scrolling body, e.g. Cancel / Confirm. */
  actions?: ReactNode
  closeLabel?: string
  /** Max width of the desktop dialog. */
  width?: number
  /** Hides the close button and ignores backdrop clicks: the caller decides when it closes. */
  dismissDisabled?: boolean
}

/** A centred dialog from the `sm` breakpoint up, a bottom sheet on phones. */
export const ResponsiveSheet = ({
  open,
  onClose,
  title,
  children,
  headerActions,
  actions,
  closeLabel,
  width = 480,
  dismissDisabled = false,
}: ResponsiveSheetProps) => {
  const { t } = useTranslation("design")
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  const titleId = useId()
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
      <DialogTitle id={titleId} component="h2">
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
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
            sx: {
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              maxHeight: "90dvh",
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
      fullWidth
      slotProps={{ paper: { sx: { maxWidth: width } } }}
    >
      {content}
    </Dialog>
  )
}
