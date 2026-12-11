export type ToolbarSyncState = {
  visible: boolean
  fetching: boolean
  error: boolean
  lastSyncedAt: string | null
  onRefresh: () => void
}
