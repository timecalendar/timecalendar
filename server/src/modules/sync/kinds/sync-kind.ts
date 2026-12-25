/**
 * What the server knows about one kind of data. Each kind has its own file, so
 * that the tickets which write their rules never edit the same one.
 */
export interface SyncKind<Fields> {
  /** Its name in a message. */
  kind: string
  /** Subjects and the marks of classes and dates are emptied, never deleted. */
  deletable: boolean
  /** Without them, a change on an unknown item is refused as `incomplete`. */
  requiredAtCreation: readonly (keyof Fields)[]
}
