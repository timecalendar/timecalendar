import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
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
import { useForkRef } from "@mui/material/utils"
import { useId, useState, type ReactNode, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { useMessageHeight } from "../Toaster/messageHeight"
import { DialogFade } from "./DialogFade"
import {
  keptInView,
  lineAbove,
  lineBelow,
  phoneSheet,
  sheetMaxHeight,
  wideSheet,
} from "./sheetStyles"
import { useKeptInView } from "./useKeptInView"
import { useScrollEdges } from "./useScrollEdges"

export type ResponsiveSheetProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** A quiet line under the title: what this page is about. */
  subtitle?: string
  children: ReactNode
  /** Shows a back arrow before the title: a step inside the sheet. */
  onBack?: () => void
  /** Optional controls placed in the header next to the close button. */
  headerActions?: ReactNode
  /** What scrolls, to bring a new step back to its start. */
  scrollRef?: Ref<HTMLElement>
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
  onBack,
  headerActions,
  scrollRef,
  actions,
  closeLabel,
  width = 480,
  quietTitle = false,
  dismissDisabled = false,
}: ResponsiveSheetProps) => {
  const { t } = useTranslation("design")
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true })
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const messageHeight = useMessageHeight()
  const slides = useSlides(open, phone)
  const maxHeight = sheetMaxHeight({ phone, messageHeight })
  const { head, foot } = useKeptInView(sheet)
  const { ref: edges, above, below } = useScrollEdges()
  const paper = useForkRef<HTMLElement>(setSheet, edges, scrollRef)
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
          ref: paper,
          role: "dialog",
          "aria-modal": true,
          "aria-labelledby": titleId,
          "aria-describedby": subtitleId,
          sx: [
            {
              maxHeight,
              // For what stays in view inside the body too, over the answers.
              "--sheet-foot": `${foot}px`,
              scrollPaddingBlock: `${head}px ${foot}px`,
            },
            phone ? phoneSheet : wideSheet(width),
          ],
        },
      }}
    >
      <Box sx={[keptInView(head > 0), head > 0 && above && lineBelow]}>
        {phone && (
          <Box
            aria-hidden
            data-testid="sheet-handle"
            sx={{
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
          {onBack && (
            <IconButton
              aria-label={t("sheet.back")}
              onClick={onBack}
              size="small"
              sx={{ ml: -2 }}
            >
              <ArrowBackRounded fontSize="small" />
            </IconButton>
          )}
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
      </Box>
      <DialogContent
        // Nothing of the body comes over the title or the answers, and its
        // texts for screen readers alone are placed in it.
        sx={{
          flex: "none",
          overflow: "visible",
          position: "relative",
          zIndex: 0,
          ...(!subtitle && { pt: 0 }),
        }}
      >
        {children}
      </DialogContent>
      <Box
        sx={[
          keptInView(foot > 0),
          foot > 0 && below && lineAbove,
          phone && { paddingBottom: "env(safe-area-inset-bottom, 0px)" },
        ]}
      >
        {actions && <DialogActions sx={{ pt: 3 }}>{actions}</DialogActions>}
      </Box>
    </Drawer>
  )
}
