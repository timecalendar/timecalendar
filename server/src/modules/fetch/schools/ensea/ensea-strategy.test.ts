import enseaStrategy from "modules/fetch/schools/ensea/ensea-strategy"

describe("ENSEA strategy", () => {
  describe("URL renamer", () => {
    it("should add the http protocol", () => {
      const url = "ade.ensea.fr/direct/"

      const newUrl = enseaStrategy.transformUrl(url, "ensea")

      expect(newUrl).toBe("http://ade.ensea.fr/direct/")
    })

    it.each(["http", "https", "HTTPS"])(
      "leaves a link that already starts with %s:// alone",
      (scheme) => {
        const url = `${scheme}://ade.ensea.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=1&projectId=2`

        expect(enseaStrategy.transformUrl(url, "ensea")).toBe(url)
      },
    )
  })
})
