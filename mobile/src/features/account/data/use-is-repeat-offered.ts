import { useOffer } from "./configuration"

/**
 * Whether an event may start to repeat, as our server last said it. False until it does. An
 * event that repeats already can be changed and stopped whatever this says.
 */
export const useIsRepeatOffered = (): boolean => useOffer()?.repeat === true
