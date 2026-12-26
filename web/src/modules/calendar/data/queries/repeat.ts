import { useQuery } from "@tanstack/react-query"
import { readIsRepeatOffered } from "../repeatServerFns"

const TEN_MINUTES = 10 * 60_000

/**
 * Whether an event without a rule may start to repeat. False until our server says so, and
 * while it does not answer.
 */
export function useIsRepeatOffered(): boolean {
  const { data } = useQuery({
    queryKey: ["repeat-offer"],
    queryFn: () => readIsRepeatOffered(),
    staleTime: TEN_MINUTES,
    meta: { silentError: true },
  })
  return data === true
}
