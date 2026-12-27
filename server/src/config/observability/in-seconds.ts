/**
 * The options of a histogram whose values are seconds. The default edges are made for
 * milliseconds: with them, all that takes less than five seconds falls in one bucket.
 * An alert or a limit on 0.5 or 2 seconds needs an edge there. The apps stop waiting
 * after 15; work without a person who waits can need `longer` edges.
 */
export const inSeconds = (description: string, longer: number[] = []) => ({
  description,
  unit: "s",
  advice: {
    explicitBucketBoundaries: [
      0.01,
      0.025,
      0.05,
      0.1,
      0.25,
      0.5,
      1,
      2,
      5,
      10,
      15,
      30,
      ...longer,
    ],
  },
})
