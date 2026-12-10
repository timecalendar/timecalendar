// The Material Symbols codepoints the app draws; icon.test.tsx pins each one
// against expo-symbols' own font table.
export const MATERIAL_GLYPHS = {
  add: 0xe145,
  add_circle: 0xe147,
  arrow_forward: 0xe5c8,
  bolt: 0xea0b,
  calendar_today: 0xe935,
  check: 0xe5ca,
  check_box: 0xe834,
  check_box_outline_blank: 0xe835,
  check_circle: 0xe86c,
  delete: 0xe872,
  error_outline: 0xe001,
  event_busy: 0xe615,
  expand_less: 0xe5ce,
  expand_more: 0xe5cf,
  group: 0xe7ef,
  link: 0xe157,
  location_on: 0xe0c8,
  more_horiz: 0xe5d3,
  notes: 0xe26c,
  open_in_new: 0xe89e,
  palette: 0xe40a,
  qr_code_scanner: 0xf206,
  radio_button_unchecked: 0xe836,
  school: 0xe80c,
  search: 0xe8b6,
  smartphone: 0xe32c,
  today: 0xe8df,
} as const

export type MaterialGlyph = keyof typeof MATERIAL_GLYPHS
