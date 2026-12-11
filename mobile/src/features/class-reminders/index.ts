// The class-reminders feature barrel — re-exports the data and ui sublayers.
// No cycle (B-2): ui/* imports the data sub-barrel directly
// (@/features/class-reminders/data), never this file.
export * from "./data"
export * from "./ui"
