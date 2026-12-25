import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import DialogActions from "@mui/material/DialogActions"
import DialogContent from "@mui/material/DialogContent"
import DialogTitle from "@mui/material/DialogTitle"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import Slide from "@mui/material/Slide"
import { useTheme } from "@mui/material/styles"
import Typography from "@mui/material/Typography"
import useMediaQuery from "@mui/material/useMediaQuery"
import { useId, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { DialogFade } from "./DialogFade"
import { phoneSheet, sheetMaxHeight, wideSheet } from "./sheetStyles"
import { useKeyboardInset } from "./useKeyboardInset"
import { useMessageRoom } from "./useMessageRoom"
import { useSheetScroll } from "./useSheetScroll"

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

/** The way a sheet comes, and leaves: turning the phone meanwhile changes nothing. */
const useSlides = (open: boolean, phone: boolean) => {
  const [wasOpen, setWasOpen] = useState(open)
  const [slides, setSlides] = useState(phone)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSlides(phone)
  }
  return slides
}

/**
 * A centred dialog from the `sm` breakpoint up, a bottom sheet on phones. Both
 * are the same elements with other styles, so what is typed stays when the phone
 * is turned.
 */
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
  const keyboardInset = useKeyboardInset(open)
  const messageRoom = useMessageRoom(open)
  const slides = useSlides(open, phone)
  const maxHeight = sheetMaxHeight({ phone, keyboardInset, messageRoom })
  const { bodyRef, isWhole } = useSheetScroll(
    [phone, !!subtitle, !!actions].join(),
  )
  const titleId = useId()
  const subtitleId = subtitle ? `${titleId}-subtitle` : undefined
  const handleClose = dismissDisabled ? undefined : onClose

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={handleClose}
      sx={phone ? undefined : { zIndex: "modal" }}
      slots={{ transition: slides ? Slide : DialogFade }}
      slotProps={{
        paper: {
          role: "dialog",
          "aria-modal": true,
          "aria-labelledby": titleId,
          "aria-describedby": subtitleId,
          sx: [
            { maxHeight },
            phone
              ? phoneSheet(keyboardInset)
              : wideSheet({ width, keyboardInset }),
          ],
        },
      }}
    >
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
      <DialogContent
        ref={bodyRef}
        // Texts for screen readers alone are placed in it, not beside it.
        sx={{
          position: "relative",
          ...(isWhole && { flexShrink: 0, overflowY: "visible" }),
        }}
      >
        {children}
      </DialogContent>
      {actions && <DialogActions>{actions}</DialogActions>}
    </Drawer>
  )
}
