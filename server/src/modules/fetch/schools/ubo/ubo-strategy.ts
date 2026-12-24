import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

const isBrestAde = (url: string) => {
  try {
    return new URL(url).hostname === "ade.univ-brest.fr"
  } catch {
    return false
  }
}

const uboStrategy = new SchoolStrategy({
  school: "ubo",
  match: [({ source }) => isBrestAde(source.url)],
  urlRenamers: [
    {
      // Some Brest exports carry the project -1, which their server does not
      // know. A student of Brest can also import from another server, where the
      // project is left alone.
      rename: (url) =>
        isBrestAde(url)
          ? url.replace(
              /([?&]projectId=)(?:-|%2D)1(?=&|#|$)/i,
              (_, parameter) => `${parameter}3`, // 2025-2026
            )
          : url,
    },
  ],
})

export default uboStrategy
