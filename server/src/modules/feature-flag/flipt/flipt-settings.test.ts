import { resolveFliptSettings } from "modules/feature-flag/flipt/flipt-settings"

const valid = {
  url: "http://flipt.lyrolab-flipt.svc.cluster.local:8080",
  environment: "timecalendar-production",
  token: "0123456789abcdef",
}

describe("resolveFliptSettings", () => {
  it("is configured when the URL, environment and token are all set", () => {
    expect(resolveFliptSettings({ ...valid, url: `${valid.url}/` })).toEqual({
      configured: true,
      settings: valid,
    })
  })

  it("trims surrounding whitespace and every trailing slash", () => {
    expect(
      resolveFliptSettings({
        url: " https://flags.lyrolab.fr// ",
        environment: " timecalendar-preprod ",
        token: " 0123456789abcdef\n",
      }),
    ).toEqual({
      configured: true,
      settings: {
        url: "https://flags.lyrolab.fr",
        environment: "timecalendar-preprod",
        token: "0123456789abcdef",
      },
    })
  })

  it("names every missing variable when nothing is set", () => {
    expect(resolveFliptSettings({})).toEqual({
      configured: false,
      problems: [
        "FLIPT_URL is not set",
        "FLIPT_ENVIRONMENT is not set",
        "FLIPT_TOKEN is not set",
      ],
    })
  })

  it("treats empty and blank values as unset, like a blank ConfigMap key", () => {
    expect(
      resolveFliptSettings({ ...valid, environment: "", token: "   " }),
    ).toEqual({
      configured: false,
      problems: ["FLIPT_ENVIRONMENT is not set", "FLIPT_TOKEN is not set"],
    })
  })

  it("stays unconfigured without a token, so no anonymous call reaches Flipt", () => {
    expect(resolveFliptSettings({ ...valid, token: undefined })).toEqual({
      configured: false,
      problems: ["FLIPT_TOKEN is not set"],
    })
  })

  it.each([
    "flipt.test:8080",
    "not a url",
    "ftp://flipt.test",
    "http://user:pass@flipt.test:8080",
    "http://flipt.test:8080/?env=x",
    "http://flipt.test:8080/#ofrep",
    "http://flipt.test:8080/?",
  ])("rejects the URL %p instead of failing startup", (url) => {
    expect(resolveFliptSettings({ ...valid, url })).toEqual({
      configured: false,
      problems: [
        "FLIPT_URL is not an http(s) base URL (no credentials, query or fragment)",
      ],
    })
  })

  it("keeps a path prefix, for a Flipt served under one", () => {
    expect(
      resolveFliptSettings({ ...valid, url: "https://example.test/flipt/" }),
    ).toMatchObject({
      configured: true,
      settings: { url: "https://example.test/flipt" },
    })
  })

  it("rejects a token or environment no HTTP header can carry, without quoting it", () => {
    const resolution = resolveFliptSettings({
      ...valid,
      environment: "timecalendar production",
      token: "0123\n4567",
    })

    expect(resolution).toEqual({
      configured: false,
      problems: [
        "FLIPT_ENVIRONMENT is not a valid HTTP header value",
        "FLIPT_TOKEN is not a valid HTTP header value",
      ],
    })
    expect(JSON.stringify(resolution)).not.toContain("0123")
  })
})
