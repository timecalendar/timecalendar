/** The shared pill shape of a status badge and a course chip. */
export const pillSx = (size: "small" | "medium") => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 1.5,
  maxWidth: "100%",
  minHeight: size === "small" ? 24 : 30,
  paddingInline: size === "small" ? 2.5 : 3.5,
  borderRadius: 999,
  border: "1px solid",
  fontSize: size === "small" ? "0.75rem" : "0.8125rem",
  fontWeight: 650,
  lineHeight: 1.2,
  whiteSpace: "nowrap" as const,
  "& > svg": { fontSize: size === "small" ? 14 : 16 },
})
