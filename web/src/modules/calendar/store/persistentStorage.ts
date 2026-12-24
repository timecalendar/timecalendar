/**
 * Best-effort request for persistent browser storage so the browser is less
 * likely to evict local workspace data. Silent no-op if unavailable or denied.
 */
export function requestPersistentStorage(): void {
  try {
    if (typeof navigator === "undefined") return
    const storage = navigator.storage
    if (typeof storage?.persist !== "function") return
    void Promise.resolve(storage.persist()).catch(() => undefined)
  } catch {
    // StorageManager unavailable or blocked (sandboxed frame, privacy mode).
  }
}
