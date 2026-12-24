import { useQuery } from "@tanstack/react-query"
import {
  getOffer,
  keepConfiguration,
  type Offer,
} from "@timecalendar/client-core/sync/configuration"

import { clientConfigurationControllerGetClientConfiguration } from "@/api/generated/client-configuration/client-configuration"
import { readApplicationInfo } from "@/features/about/data"
import { getString, setString, STORAGE_KEYS, useStoredString } from "@/storage"

function parse(kept: string | undefined): unknown {
  try {
    return JSON.parse(kept ?? "null")
  } catch {
    return null
  }
}

/** Keeps what our server says. Without an answer, the last one stays. */
async function refreshConfiguration() {
  const answer = await clientConfigurationControllerGetClientConfiguration()
  const kept = parse(getString(STORAGE_KEYS.clientConfiguration))
  const configuration = keepConfiguration(kept, answer)
  setString(STORAGE_KEYS.clientConfiguration, JSON.stringify(configuration))
  return configuration
}

/**
 * Asks our server, never the login server, what the apps may offer. The root of the app
 * mounts it: the request goes out beside the first screen, which waits for nothing and
 * shows the answer of the last time.
 */
export function useConfigurationRefresh(): { isLoading: boolean } {
  const { isLoading } = useQuery({
    queryKey: ["clientConfiguration"],
    queryFn: refreshConfiguration,
    retry: false,
  })
  return { isLoading }
}

/** What this version of the app may offer. Null when no server ever said it. */
export function useOffer(): Offer | null {
  const kept = useStoredString(STORAGE_KEYS.clientConfiguration)
  const configuration = keepConfiguration(parse(kept), null)
  if (!configuration) return null
  const info = readApplicationInfo()
  const version = "version" in info ? info.version : "unknown"
  return getOffer(configuration, { platform: "phone", version })
}
