const rule = require("./no-restricted-syntax")
const { createRuleTester } = require("./rule-tester")

const ruleTester = createRuleTester()

const fontScaling = [
  {
    selector:
      "JSXAttribute[name.name='allowFontScaling'][value.expression.value=false]",
    message: "Keep font scaling.",
  },
  {
    selector: "Property[key.name='allowFontScaling'][value.value=false]",
    message: "Keep font scaling.",
  },
]
const dynamicImport = [
  {
    selector: "ImportExpression[source.value=/^date-fns-tz/]",
    message: "Import date-fns-tz statically.",
  },
]

ruleTester.run("no-restricted-syntax", rule, {
  valid: [
    { code: `const a = <Text allowFontScaling />`, options: fontScaling },
    { code: `const a = { allowFontScaling: true }`, options: fontScaling },
    { code: `const load = () => import("date-fns")`, options: dynamicImport },
    { code: `const a = <Text allowFontScaling={false} />`, options: [] },
  ],
  invalid: [
    {
      code: `const a = <Text allowFontScaling={false} />`,
      options: fontScaling,
      errors: [{ message: "Keep font scaling." }],
    },
    {
      code: `const a = { ...{ allowFontScaling: false } }`,
      options: fontScaling,
      errors: [{ message: "Keep font scaling." }],
    },
    {
      code: `const load = () => import("date-fns-tz/fp")`,
      options: dynamicImport,
      errors: [{ message: "Import date-fns-tz statically." }],
    },
    {
      // Two options sharing a selector both report.
      code: `const a = { allowFontScaling: false }`,
      options: [fontScaling[1], { ...fontScaling[1], message: "Also." }],
      errors: [{ message: "Keep font scaling." }, { message: "Also." }],
    },
  ],
})
