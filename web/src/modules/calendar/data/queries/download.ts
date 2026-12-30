import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query"

export type Download<Module extends object> = {
  name: string
  load: () => Promise<Module>
}

export const downloadKey = ({ name }: { name: string }) => ["download", name]

export const downloadQuery = <Module extends object>({
  name,
  load,
}: Download<Module>) =>
  queryOptions({
    queryKey: downloadKey({ name }),
    queryFn: load,
    // Explicit so prefetchQuery/fetchQuery keep the standard retry policy too.
    retry: 3,
    // Without a network, the browser may still have it. If not, it waits for the network.
    networkMode: "offlineFirst",
    // A module does not change, and is not data to compare.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
    meta: { silentError: true },
  })

export type DownloadOptions<Module extends object> = Download<Module> & {
  isNeeded: boolean
}

/**
 * A part of the website that is downloaded once it is needed. Null until it is there. Tried
 * again when it fails, without a word: `React.lazy` would break the whole page.
 */
export function useDownload<Module extends object>({
  isNeeded,
  ...download
}: DownloadOptions<Module>): Module | null {
  const { data } = useQuery({ ...downloadQuery(download), enabled: isNeeded })
  return data ?? null
}

/**
 * The same for what the screen cannot do without. It suspends, and what fails goes to a
 * `SuspenseErrorBoundary`: its button downloads it again, which `React.lazy` never does.
 */
export function useNeededDownload<Module extends object>(
  download: Download<Module>,
): Module {
  return useSuspenseQuery(downloadQuery(download)).data
}
