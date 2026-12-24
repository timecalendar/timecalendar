/** Makes a promise of a function: what it throws rejects the promise. */
export const later =
  <Args extends unknown[], Result>(run: (...args: Args) => Result) =>
  (...args: Args): Promise<Result> =>
    new Promise((resolve) => {
      resolve(run(...args))
    })
