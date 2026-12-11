import { resolveFliptSettings } from "modules/feature-flag/flipt/flipt-settings"

describe("resolveFliptSettings", () => {
  it("is configured when the URL, environment and token are all set", () => {
    expect(
      resolveFliptSettings({
        url: "http://flipt.lyrolab-flipt.svc.cluster.local:8080/",
        environment: "timecalendar-production",
        token: "secret-token",
      }),
    ).toEqual({
      configured: true,
      settings: {
        url: "http://flipt.lyrolab-flipt.svc.cluster.local:8080",
        environment: "timecalendar-production",
        token: "secret-token",
      },
    })
  })

  it("trims surrounding whitespace and every trailing slash", () => {
    expect(
      resolveFliptSettings({
        url: " https://flags.lyrolab.fr// ",
        environment: " timecalendar-preprod ",
        token: " secret-token\n",
      }),
    ).toEqual({
      configured: true,
      settings: {
        url: "https://flags.lyrolab.fr",
        environment: "timecalendar-preprod",
        token: "secret-token",
      },
    })
  })

  it("names every missing variable when nothing is set", () => {
    expect(resolveFliptSettings({})).toEqual({
      configured: false,
      missing: ["FLIPT_URL", "FLIPT_ENVIRONMENT", "FLIPT_TOKEN"],
    })
  })

  it("treats empty and blank values as unset, like a blank ConfigMap key", () => {
    expect(
      resolveFliptSettings({
        url: "http://flipt.test:8080",
        environment: "",
        token: "   ",
      }),
    ).toEqual({
      configured: false,
      missing: ["FLIPT_ENVIRONMENT", "FLIPT_TOKEN"],
    })
  })

  it("stays unconfigured without a token, so no anonymous call reaches Flipt", () => {
    expect(
      resolveFliptSettings({
        url: "http://flipt.test:8080",
        environment: "timecalendar-test",
      }),
    ).toEqual({ configured: false, missing: ["FLIPT_TOKEN"] })
  })
})
