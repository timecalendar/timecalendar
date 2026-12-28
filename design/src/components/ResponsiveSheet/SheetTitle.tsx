import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import DialogTitle from "@mui/material/DialogTitle"
import IconButton from "@mui/material/IconButton"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { SymbolTile, type SymbolTileProps } from "../SymbolTile/SymbolTile"

type SheetTitleProps = {
  id: string
  title: ReactNode
  phone: boolean
  quiet: boolean
  symbol?: Pick<SymbolTileProps, "icon" | "tone">
  onBack?: () => void
  headerActions?: ReactNode
  /** None: there is no close button. */
  onClose?: () => void
  closeLabel?: string
}

/** The name of a sheet, with the way back and the way out. */
export const SheetTitle = ({
  id,
  title,
  phone,
  quiet,
  symbol,
  onBack,
  headerActions,
  onClose,
  closeLabel,
}: SheetTitleProps) => {
  const { t } = useTranslation("design")
  return (
    <DialogTitle
      id={id}
      component="h2"
      sx={[
        phone && { pt: 2 },
        !!symbol && {
          flexDirection: "column",
          textAlign: "center",
          position: "relative",
          gap: 4,
          pt: phone ? 4 : 8,
          px: 6,
          pb: 4,
        },
      ]}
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
      {symbol && <SymbolTile {...symbol} />}
      <Box
        component="span"
        sx={{
          flex: symbol ? "none" : 1,
          minWidth: 0,
          textWrap: "balance",
          ...(quiet && {
            typography: "label",
            color: "text.secondary",
          }),
        }}
      >
        {title}
      </Box>
      {headerActions}
      {onClose && (
        <IconButton
          aria-label={closeLabel ?? t("sheet.close")}
          onClick={onClose}
          size="small"
          sx={
            symbol
              ? { position: "absolute", top: phone ? 0 : 12, right: 16 }
              : { mr: -2 }
          }
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      )}
    </DialogTitle>
  )
}
