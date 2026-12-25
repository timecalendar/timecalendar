// What Node has and the engine of the phone does not, taken away for the code of the app.
// A test that passes only thanks to Node hides an app that stops on every phone.

const toSorted = Object.getOwnPropertyDescriptor(Array.prototype, "toSorted")!

const remove = () => {
  delete (Array.prototype as { toSorted?: unknown }).toSorted
}

/**
 * For a test file, from its import on: no `toSorted`, and a `finally` that calls what it
 * is given without a look, as in Hermes. Node lets `finally(undefined)` through.
 */
export function missAsHermes(): void {
  remove()
  // eslint-disable-next-line no-extend-native -- it takes away what only Node allows
  Promise.prototype.finally = function (work) {
    return this.then(
      (value: unknown) => Promise.resolve(work!()).then(() => value),
      (error: unknown) =>
        Promise.resolve(work!()).then(() => {
          throw error
        }),
    )
  }
}

/** The same functions, run by Node: a server is no phone. All of them end at once. */
export function withNode<T extends object>(server: T): T {
  const run = (work: () => unknown) => {
    // eslint-disable-next-line no-extend-native -- it puts back what Node has
    Object.defineProperty(Array.prototype, "toSorted", toSorted)
    try {
      return work()
    } finally {
      remove()
    }
  }
  return new Proxy(server, {
    get: (target, name) => {
      const value: unknown = Reflect.get(target, name)
      return typeof value === "function"
        ? (...given: unknown[]) =>
            run(() => Reflect.apply(value, target, given) as unknown)
        : value
    },
  })
}
