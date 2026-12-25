import { htmlLines } from "modules/fetch/readers/html-to-text"

describe("htmlLines", () => {
  const url = "https://example.org/cours?a=1"

  it.each([`"${url}"`, `'${url}'`, url])(
    "keeps the link of href=%s",
    (href) => {
      expect(htmlLines(`<p><a href=${href}>Support</a></p>`)).toEqual([
        `Support : ${url}`,
      ])
    },
  )
})
