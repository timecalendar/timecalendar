export function createBootstrapStage(
  operation: () => Promise<unknown>,
): () => Promise<void> {
  let promise: Promise<void> | undefined
  return () => {
    promise ??= operation().then(
      () => undefined,
      (error: unknown) => {
        // A failed stage must run again on Retry, not replay its rejection.
        promise = undefined
        throw error
      },
    )
    return promise
  }
}
