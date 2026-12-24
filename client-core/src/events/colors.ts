/** The colours offered for a personal event, each with a name to translate. */
export const EVENT_COLORS = [
  { hex: "#E91E63", name: "pink" },
  { hex: "#9C27B0", name: "purple" },
  { hex: "#3F51B5", name: "indigo" },
  { hex: "#03A9F4", name: "lightBlue" },
  { hex: "#009688", name: "teal" },
  { hex: "#4CAF50", name: "green" },
  { hex: "#FF9800", name: "orange" },
  { hex: "#795548", name: "brown" },
] as const

export const DEFAULT_EVENT_COLOR = EVENT_COLORS[0].hex
