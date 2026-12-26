import { useQuery } from "@tanstack/react-query"

export type DownloadOptions<Module extends object> = {
  name: string
  load: () => Promise<Module>
  isNeeded: boolean
}

/**
 * A part of the website that is downloaded once it is needed. Null until it is there. Tried
 * again when it fails, without a word: `React.lazy` would break the whole page.
 */
export function useDownload<Module extends object>({
  name,
  load,
  isNeeded,
}: DownloadOptions<Module>): Module | null {
  const { data } = useQuery({
    queryKey: ["download", name],
    queryFn: load,
    enabled: isNeeded,
    // A module does not change, and is not data to compare.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
    meta: { silentError: true },
  })
  return data ?? null
}
