import { queryOptions, useQuery } from "@tanstack/react-query"
import { readIsRepeatOffered } from "../repeatServerFns"

const TEN_MINUTES = 10 * 60_000

export const repeatOfferQuery = () =>
  queryOptions({
    queryKey: ["repeat-offer"],
    queryFn: () => readIsRepeatOffered(),
    // Explicit so preload fetchQuery keeps the standard retry policy too.
    retry: 3,
    staleTime: TEN_MINUTES,
    meta: { silentError: true },
  })

/**
 * Whether an event without a rule may start to repeat. False until our server says so, and
 * while it does not answer.
 */
export function useIsRepeatOffered(): boolean {
  const { data } = useQuery(repeatOfferQuery())
  return data === true
}
