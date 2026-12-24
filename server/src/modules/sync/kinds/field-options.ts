import type { ApiPropertyOptions } from "@nestjs/swagger"

/** `#2F6FED` */
export const COLOR: ApiPropertyOptions = {
  type: String,
  pattern: "^#[0-9A-Fa-f]{6}$",
}

export const INSTANT: ApiPropertyOptions = {
  type: String,
  format: "date-time",
  description: "UTC.",
}

export const EXAM: ApiPropertyOptions = {
  enum: ["yes", "no"],
  nullable: true,
  description: "Null: decided by the title, as without an account.",
}

export type Exam = "yes" | "no"
