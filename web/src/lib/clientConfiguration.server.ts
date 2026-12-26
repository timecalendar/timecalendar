import { ClientConfigurationApi } from "@timecalendar/api-client"
import type { ClientConfiguration } from "@timecalendar/client-core/sync"
import {
  getOffer,
  keepConfiguration,
  type Offer,
} from "@timecalendar/client-core/sync/configuration"
import { createApiInstance } from "./api"

let configuration: ClientConfiguration | null = null

/**
 * What our API lets the website offer now. An answer that is lost changes nothing: before
 * the first one, nothing is offered.
 */
export async function readWebOffer({
  timeout,
}: {
  /** Shorter than the usual ten seconds, for a page that waits for it. */
  timeout?: number
} = {}): Promise<Offer> {
  const answer = await createApiInstance(ClientConfigurationApi)
    .getClientConfiguration(undefined, timeout === undefined ? {} : { timeout })
    .then(
      ({ data }) => data,
      () => null,
    )
  configuration = keepConfiguration(configuration, answer)
  return getOffer(configuration, { platform: "web" })
}
