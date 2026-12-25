import { UrlRenamer } from "modules/fetch/renamers/url-renamer"

/**
 * The servers that Grenoble and Savoie share ask for a first date when the link
 * has a last one.
 */
const grenetFirstDateRenamer: UrlRenamer = {
  rename: (url) =>
    url.includes("grenet.fr") && !url.includes("&firstDate=")
      ? url.replace(
          /&lastDate=([0-9]{4}-[0-9]{2}-[0-9]{2})/,
          "&firstDate=2019-08-26&lastDate=$1",
        )
      : url,
}

export default grenetFirstDateRenamer
