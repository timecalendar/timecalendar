// ESLint's core `no-restricted-syntax`, which Oxlint does not implement
// natively: each option is an esquery selector and the message to report on
// every node it matches. Same option shape as the core rule's object form.
module.exports = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow syntax matched by the configured selectors.",
    },
    schema: {
      type: "array",
      items: {
        type: "object",
        properties: {
          selector: { type: "string" },
          message: { type: "string" },
        },
        required: ["selector", "message"],
        additionalProperties: false,
      },
    },
  },
  create(context) {
    const bySelector = new Map()
    for (const { selector, message } of context.options) {
      bySelector.set(selector, [...(bySelector.get(selector) ?? []), message])
    }
    return Object.fromEntries(
      [...bySelector].map(([selector, messages]) => [
        selector,
        (node) => {
          for (const message of messages) context.report({ node, message })
        },
      ]),
    )
  },
}
