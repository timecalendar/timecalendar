import libSlugify from "slugify"

const SLUGIFY_OPTIONS = {
  remove: /[*+~.()'"!:@]/g,
  lower: true,
}

const SLUG_CACHE_MAX = 16_384
const slugCache = new Map<string, string>()

export const slugify = (text: string): string => {
  const cached = slugCache.get(text)
  if (cached !== undefined) return cached

  const result = libSlugify(text, SLUGIFY_OPTIONS).replace(/[^a-z0-9-]/g, "")
  if (slugCache.size >= SLUG_CACHE_MAX) {
    slugCache.clear()
  }
  slugCache.set(text, result)
  return result
}
