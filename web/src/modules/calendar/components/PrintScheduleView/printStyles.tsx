import GlobalStyles from "@mui/material/GlobalStyles"

/** Put on the interactive page: hidden on paper. */
export const SCREEN_ONLY_CLASS = "tc-screen-only"
/** The printout: hidden on screen. */
export const PRINT_ONLY_CLASS = "tc-print-only"

/** Swaps the page and the printout on paper. */
export const printStyles = (
  <GlobalStyles
    styles={{
      "@media screen": {
        [`.${PRINT_ONLY_CLASS}`]: { display: "none !important" },
      },
      "@media print": {
        // Zero page margin suppresses browser URL headers/footers on paper.
        "@page": { margin: 0 },
        ".tc-print-root": { padding: "12mm" },
        ":root, html, body": {
          colorScheme: "light",
          background: "#fff !important",
          color: "#000 !important",
          height: "auto !important",
          overflow: "visible !important",
        },
        // The app chrome and everything floating over it.
        [`.${SCREEN_ONLY_CLASS}, .MuiModal-root, .MuiPopover-root, .MuiPopper-root, .MuiTooltip-popper, [data-sonner-toaster]`]:
          { display: "none !important" },
        [`.${PRINT_ONLY_CLASS}`]: { display: "block !important" },
      },
    }}
  />
)

// Fixed ink colours: the printout never follows the dark scheme.
export const PRINT_CSS = `
.tc-print-root { color: #000; background: #fff; font-size: 10.5pt; line-height: 1.35; }
.tc-print-header { border-bottom: 2px solid #000; padding-bottom: 6pt; margin-bottom: 10pt; }
.tc-print-header h1 { font-size: 16pt; font-weight: 800; margin: 0; }
.tc-print-header p { margin: 2pt 0 0; font-size: 10.5pt; color: #333; }
.tc-print-day { margin-top: 10pt; }
.tc-print-day h2 { font-size: 11.5pt; font-weight: 750; margin: 0 0 4pt; padding-bottom: 2pt; border-bottom: 1px solid #999; break-after: avoid; page-break-after: avoid; }
.tc-print-event { display: grid; grid-template-columns: 29mm 1fr; gap: 3mm; padding: 4pt 6pt; margin-bottom: 4pt; border: 1px solid #bbb; border-inline-start: 4pt solid #000; border-radius: 3pt; break-inside: avoid; page-break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tc-print-time { font-weight: 700; font-variant-numeric: tabular-nums; }
.tc-print-title { display: flex; align-items: baseline; gap: 5pt; font-weight: 700; }
.tc-print-name { flex: 1; min-width: 0; }
.tc-print-event[data-canceled="true"] .tc-print-name { text-decoration: line-through; }
.tc-print-dot { flex-shrink: 0; width: 7pt; height: 7pt; border-radius: 50%; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tc-print-repeat { align-self: center; font-size: 10pt; color: #333; }
.tc-print-type { flex-shrink: 0; font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #333; }
.tc-print-meta { display: flex; flex-wrap: wrap; column-gap: 12pt; margin-top: 1pt; color: #333; }
.tc-print-empty { color: #333; }
.tc-print-footer { margin-top: 14pt; font-size: 8.5pt; color: #555; }
`
