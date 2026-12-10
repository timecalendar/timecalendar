import _ from "lodash"

/** Every leaf path of `obj`: `a.b`, `list[0].c`. */
export function getObjectPaths(obj: unknown, parentKey?: string): string[] {
  let result: string[]
  if (Array.isArray(obj)) {
    let idx = 0
    result = _.flatMap(obj, function (item: unknown) {
      return getObjectPaths(item, `${parentKey || ""}[${idx++}]`)
    })
  } else if (_.isPlainObject(obj)) {
    const record = obj as Record<string, unknown>
    result = _.flatMap(_.keys(record), function (key) {
      return _.map(getObjectPaths(record[key], key), function (subkey) {
        return (parentKey ? `${parentKey}.` : "") + subkey
      })
    })
  } else {
    result = []
  }
  return _.concat(result, parentKey || [])
}
