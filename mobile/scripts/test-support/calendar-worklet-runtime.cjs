const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const babel = require("@babel/core")

const mobileRoot = path.dirname(require.resolve("../../package.json"))
const rendererRoot =
  process.env.CALENDAR_WORKLET_SOURCE_ROOT ??
  path.join(mobileRoot, "src/features/calendar/renderer")
const compiled = new Map()
// The CommonJS transform is babel-preset-expo's dependency, not ours: resolve
// it from the preset when the store does not hoist it (pnpm's global store).
function resolveBabelDependency(name) {
  try {
    return require.resolve(name, { paths: [mobileRoot] })
  } catch {
    const preset = path.dirname(
      require.resolve("babel-preset-expo", { paths: [mobileRoot] }),
    )
    return require.resolve(name, { paths: [preset] })
  }
}
const commonJsPlugin = resolveBabelDependency(
  "@babel/plugin-transform-modules-commonjs",
)

function compile(file, extraExports = [], expo = true) {
  const key = `${file}:${extraExports}:${expo}`
  if (!compiled.has(key)) {
    const source =
      fs.readFileSync(file, "utf8") +
      (extraExports.length ? `\nexport { ${extraExports.join(",")} };` : "")
    compiled.set(
      key,
      babel.transformSync(source, {
        filename: file,
        cwd: mobileRoot,
        envName: "development",
        babelrc: false,
        configFile: expo ? path.join(mobileRoot, "babel.config.js") : false,
        presets: expo ? [] : [require.resolve("@babel/preset-typescript")],
        plugins: [commonJsPlugin],
        caller: {
          name: "metro",
          platform: "ios",
          isDev: true,
          engine: "hermes",
          supportsStaticESM: true,
          supportsReactCompiler: true,
        },
      }).code,
    )
  }
  return compiled.get(key)
}

function evaluate(code, imports) {
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: (name) => {
      if (name.startsWith("@babel/runtime/helpers/"))
        return require(resolveBabelDependency(name))
      assert.ok(name in imports, `Unexpected dependency: ${name}`)
      return imports[name]
    },
    // The real mapper tests plain-object prototypes; use the same realm for
    // inputs and the registry instead of accidentally filtering every object.
    Object,
    Math,
    Map,
    Set,
    Symbol,
    global: { Error },
    queueMicrotask,
    requestAnimationFrame: queueMicrotask,
  })
  return module.exports
}

const mapperFile = path.join(
  mobileRoot,
  "node_modules/react-native-reanimated/src/mappers.ts",
)
const { createMapperRegistry } = evaluate(
  compile(mapperFile, ["createMapperRegistry"], false),
  {
    "react-native-worklets": {},
    "./common": { IS_JEST: true },
    "./isSharedValue": {
      isSharedValue: (value) => value?._isReanimatedSharedValue === true,
    },
  },
)
const timeGrid = evaluate(
  compile(path.join(mobileRoot, "src/features/calendar/data/time-grid.ts")),
  { "./day-key": {} },
)
const eventDate = evaluate(
  compile(path.join(mobileRoot, "src/features/calendar/data/event-date.ts")),
  {},
)

// ---------------------------------------------------------------------------
// Closure-safety inspection of every production renderer worklet.
//
// Each renderer file is compiled exactly as Metro does (Expo preset, React
// Compiler, worklets plugin). Every worklet SITE in the source — a "worklet"
// directive, or a callback the plugin must auto-workletize (animated hooks,
// gesture callbacks, animation callbacks) — must come out as exactly one
// compiled worklet carrying `__workletHash`, `__initData` and a `__closure`
// that matches its init code. Every captured value is then classified, and
// anything that cannot cross to the UI runtime is reported: a `new Date()` /
// `Map` / `Set` instance, a plain JS function called on the UI thread instead
// of through `scheduleOnRN`, a non-worklet module helper, a global.

const RENDERER_WORKLET_FILES = [
  "owned-calendar-canvas.tsx",
  "owned-calendar-geometry.ts",
  "owned-calendar-zoom.ts",
  "owned-calendar-pager.ts",
  "owned-calendar-pager-gesture.ts",
  "owned-calendar-pager-slot.tsx",
  "owned-calendar-coordinator.ts",
  "owned-calendar-page.tsx",
  "owned-calendar-header.tsx",
]

const AUTO_WORKLET_HOOKS = new Set([
  "useAnimatedStyle",
  "useAnimatedProps",
  "useDerivedValue",
  "useAnimatedReaction",
  "useFrameCallback",
  "useAnimatedScrollHandler",
])
const GESTURE_CALLBACK =
  /^on(Begin|Start|Update|Change|End|Finalize|TouchesDown|TouchesMove|TouchesUp|TouchesCancelled)$/
const ANIMATION_WITH_CALLBACK = new Set([
  "withSpring",
  "withTiming",
  "withDecay",
])
// Library entry points that are themselves UI-runtime safe to capture.
const UI_SAFE_LIBRARY = new Set([
  "scheduleOnRN",
  "runOnJS",
  "withSpring",
  "withTiming",
  "withDecay",
  "cancelAnimation",
  "scrollTo",
  "measure",
  "interpolate",
])
const REMOTE_CALLS = new Set(["scheduleOnRN", "runOnJS"])
// Hooks whose result is a shared value / animated ref: always capturable.
const SHARED_HOOKS = new Set([
  "useSharedValue",
  "useAnimatedRef",
  "useDerivedValue",
  "makeMutable",
])

const astCache = new Map()
function compileAst(file, source = fs.readFileSync(file, "utf8")) {
  const key = `${file}\0${source}`
  if (!astCache.has(key)) {
    astCache.set(
      key,
      babel.transformSync(source, {
        filename: file,
        cwd: mobileRoot,
        envName: "development",
        babelrc: false,
        configFile: path.join(mobileRoot, "babel.config.js"),
        plugins: [commonJsPlugin],
        ast: true,
        caller: {
          name: "metro",
          platform: "ios",
          isDev: true,
          engine: "hermes",
          supportsStaticESM: true,
          supportsReactCompiler: true,
        },
      }).ast,
    )
  }
  return astCache.get(key)
}

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
function decodeVlq(segment) {
  const values = []
  let value = 0
  let shift = 0
  for (const char of segment) {
    const digit = BASE64.indexOf(char)
    value += (digit & 31) << shift
    if (digit & 32) shift += 5
    else {
      values.push(value & 1 ? -(value >> 1) : value >> 1)
      value = 0
      shift = 0
    }
  }
  return values
}

// The worklet's original (1-based line, 0-based column): the first mapping of
// the source map the plugin embeds in its init data.
function originalPosition(sourceMap) {
  const { mappings } = JSON.parse(sourceMap)
  const [, , line, column] = decodeVlq(mappings.split(/[,;]/)[0])
  return { line: line + 1, column }
}

function calleeName(callee) {
  if (callee.type === "Identifier") return callee.name
  if (callee.type === "MemberExpression" && !callee.computed)
    return callee.property.name
  if (callee.type === "SequenceExpression")
    return calleeName(callee.expressions.at(-1))
  return undefined
}

function gestureKind(call) {
  let node = call.callee
  while (node) {
    if (node.type === "MemberExpression") node = node.object
    else if (node.type === "CallExpression") {
      const callee = node.callee
      if (
        callee.type === "MemberExpression" &&
        callee.object.type === "Identifier" &&
        callee.object.name === "Gesture"
      )
        return callee.property.name
      node = callee
    } else return "Gesture"
  }
  return "Gesture"
}

function declaredName(fnPath) {
  if (fnPath.node.id && fnPath.isFunctionDeclaration())
    return fnPath.node.id.name
  let current = fnPath.parentPath
  while (current) {
    if (current.isVariableDeclarator()) return current.node.id.name
    if (current.isObjectProperty() || current.isObjectMethod())
      return current.node.key.name
    if (current.isFunctionDeclaration()) return current.node.id.name
    if (current.isReturnStatement()) {
      const fn = current.getFunctionParent()
      return fn ? declaredName(fn) : undefined
    }
    if (current.isProgram()) return undefined
    current = current.parentPath
  }
  return undefined
}

/** Every worklet site in the SOURCE, labelled by what a reader calls it. */
function sourceWorkletSites(file, source = fs.readFileSync(file, "utf8")) {
  const ast = babel.parseSync(source, {
    filename: file,
    babelrc: false,
    configFile: false,
    presets: [require.resolve("@babel/preset-typescript")],
  })
  const sites = []
  babel.traverse(ast, {
    Function(fnPath) {
      const { node, parentPath } = fnPath
      const directive =
        node.body.type === "BlockStatement" &&
        node.body.directives.some((d) => d.value.value === "worklet")
      let label
      if (
        parentPath.isCallExpression() &&
        parentPath.node.arguments.includes(node)
      ) {
        const call = parentPath.node
        const name = calleeName(call.callee)
        if (AUTO_WORKLET_HOOKS.has(name)) {
          label =
            name === "useAnimatedReaction"
              ? `${declaredName(parentPath)}.useAnimatedReaction#${call.arguments.indexOf(node) === 0 ? "prepare" : "react"}`
              : declaredName(parentPath)
        } else if (
          call.callee.type === "MemberExpression" &&
          GESTURE_CALLBACK.test(name)
        ) {
          label = `${gestureKind(call)}.${name}`
        } else if (
          ANIMATION_WITH_CALLBACK.has(name) &&
          call.arguments.at(-1) === node
        ) {
          label = `${declaredName(parentPath)}.${name}#callback`
        }
      } else if (
        (parentPath.isObjectProperty() || fnPath.isObjectMethod()) &&
        fnPath.findParent(
          (p) =>
            p.isCallExpression() &&
            calleeName(p.node.callee) === "useAnimatedScrollHandler",
        )
      ) {
        const key = (fnPath.isObjectMethod() ? node : parentPath.node).key.name
        label = `useAnimatedScrollHandler.${key}`
      }
      if (label === undefined && directive) label = declaredName(fnPath)
      if (label === undefined) return
      sites.push({
        label,
        line: node.loc.start.line,
        column: node.loc.start.column,
      })
    },
  })
  return sites
}

function requireSource(binding) {
  // `var _x = require("src")` or `_interopRequire*(require("src"))`.
  const init = binding?.path.isVariableDeclarator()
    ? binding.path.node.init
    : null
  let node = init
  if (node?.type === "MemberExpression") node = node.object
  if (node?.type === "CallExpression" && node.callee.type === "Identifier") {
    if (node.callee.name === "require") return node.arguments[0].value
    return requireSource({
      path: {
        isVariableDeclarator: () => true,
        node: { init: node.arguments[0] },
      },
    })
  }
  return undefined
}

function isWorkletFactoryCall(node) {
  return (
    node?.type === "CallExpression" &&
    node.callee.type === "FunctionExpression" &&
    node.callee.id?.name.endsWith("Factory") === true
  )
}

function isCacheRead(node) {
  return (
    node.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    node.object.name === "$"
  )
}

function containsUnsafe(node) {
  let unsafe
  babel.traverse(
    babel.types.file(
      babel.types.program([babel.types.expressionStatement(node)]),
    ),
    {
      NewExpression(p) {
        unsafe ??= `a \`new ${p.node.callee.name ?? "…"}()\` instance`
      },
      Function(p) {
        unsafe ??= "a plain JS function"
        p.skip()
      },
    },
  )
  return unsafe
}

// The uses of a closure name inside the worklet's own code: are they all the
// first argument of `scheduleOnRN` / `runOnJS` (a remote JS handle)?
function closureUses(code, name) {
  const ast = babel.parseSync(code, { babelrc: false, configFile: false })
  const uses = { remote: 0, direct: 0 }
  babel.traverse(ast, {
    VariableDeclarator(declarator) {
      const { id, init } = declarator.node
      if (
        id.type !== "ArrayPattern" ||
        init?.type !== "MemberExpression" ||
        init.object.type !== "ThisExpression" ||
        init.property.name !== "__closure"
      )
        return
      const binding = declarator.scope.getBinding(name)
      for (const reference of binding?.referencePaths ?? []) {
        const parent = reference.parentPath
        // Handed on to a nested worklet's factory: that worklet is inspected
        // on its own.
        if (
          parent.isArrayExpression() &&
          parent.parentPath.isCallExpression() &&
          isWorkletFactoryCall(parent.parentPath.node)
        )
          continue
        const handle =
          parent.isMemberExpression() && parent.node.object === reference.node
            ? parent
            : reference
        const call = handle.parentPath
        if (
          call.isCallExpression() &&
          call.node.arguments[0] === handle.node &&
          REMOTE_CALLS.has(calleeName(call.node.callee))
        )
          uses.remote++
        else uses.direct++
      }
      declarator.stop()
    },
  })
  return uses
}

/**
 * Every compiled worklet of a file with its original position, hash, closure
 * names and the problems found in its captures. `resolveImport(source, name)`
 * returns the runtime value of an imported binding (or `undefined`).
 */
function inspectCompiledWorklets(file, resolveImport, source) {
  const ast = compileAst(file, source)
  const initData = new Map()
  const worklets = []
  babel.traverse(ast, {
    VariableDeclarator(p) {
      const id = p.node.id.name
      if (!/^_worklet_\d+_init_data$/.test(id ?? "")) return
      const fields = Object.fromEntries(
        p.node.init.properties.map((prop) => [prop.key.name, prop.value.value]),
      )
      initData.set(id, fields)
    },
  })
  babel.traverse(ast, {
    FunctionExpression(factoryPath) {
      const factoryName = factoryPath.node.id?.name
      if (!factoryName?.endsWith("Factory")) return
      const call = factoryPath.parentPath
      // The factory returns the worklet: `return name;` (a declared worklet
      // keeps its own name inside a `name_fileTs1Factory`).
      const returned = factoryPath.node.body.body.find(
        (statement) => statement.type === "ReturnStatement",
      )?.argument
      const name =
        returned?.type === "Identifier"
          ? returned.name
          : factoryName.slice(0, -"Factory".length)
      const problems = []
      const assigned = {}
      for (const statement of factoryPath.node.body.body) {
        const expr = statement.expression
        if (
          expr?.type === "AssignmentExpression" &&
          expr.left.type === "MemberExpression" &&
          expr.left.object.name === name
        )
          assigned[expr.left.property.name] = expr.right
      }
      const hash = assigned.__workletHash
      if (hash?.type !== "NumericLiteral" || !(hash.value > 0))
        problems.push(`${name}: missing numeric __workletHash`)
      const args = call.node.arguments[0]?.elements ?? []
      const captured = args.slice(1)
      // A worklet that captures nothing carries no `__closure` at all.
      if (assigned.__closure?.type !== "ArrayExpression" && captured.length > 0)
        problems.push(`${name}: missing __closure`)
      const dataName = assigned.__initData?.name
      const data = initData.get(dataName)
      if (data === undefined) problems.push(`${name}: missing __initData`)
      const closureNames = (assigned.__closure?.elements ?? []).map((e) =>
        e.type === "Identifier"
          ? e.name
          : babel.types.isMemberExpression(e)
            ? e.property.name
            : "?",
      )
      const destructured = /const\[([^\]]*)\]=this\.__closure/.exec(
        data?.code ?? "",
      )?.[1]
      const codeNames = destructured ? destructured.split(",") : []
      if (codeNames.join(",") !== closureNames.join(","))
        problems.push(
          `${name}: __closure [${closureNames}] does not match its init code [${codeNames}]`,
        )
      const position = data ? originalPosition(data.sourceMap) : undefined

      captured.forEach((expr, index) => {
        const closureName = codeNames[index] ?? `#${index}`
        const verdict = classifyCapture(call, expr, resolveImport)
        if (verdict.unsafe) {
          problems.push(
            `${name} captures \`${closureName}\`: ${verdict.unsafe}`,
          )
          return
        }
        const uses = closureUses(data?.code ?? "", closureName)
        if (verdict.remoteOnly && uses.direct > 0)
          problems.push(
            `${name} calls the JS function \`${closureName}\` on the UI thread (wrap it in scheduleOnRN)`,
          )
        if (uses.remote > 0 && uses.direct > 0)
          problems.push(
            `${name} uses \`${closureName}\` both as a remote JS handle and directly`,
          )
      })
      worklets.push({
        name,
        hash: hash?.value,
        closure: codeNames,
        line: position?.line,
        column: position?.column,
        problems,
      })
    },
  })
  return worklets
}

function classifyCapture(call, expr, resolveImport, seen = new Set()) {
  if (expr.type === "MemberExpression" && expr.object.type === "Identifier") {
    const binding = call.scope.getBinding(expr.object.name)
    const source = requireSource(binding)
    if (source !== undefined) {
      const member = expr.property.name
      if (
        source === "react-native-reanimated" ||
        source === "react-native-worklets"
      ) {
        return UI_SAFE_LIBRARY.has(member)
          ? {}
          : {
              unsafe: `the library export \`${member}\` is not UI-runtime safe`,
            }
      }
      const value = resolveImport(source, member)
      if (typeof value === "function") {
        return typeof value.__workletHash === "number"
          ? {}
          : { unsafe: `\`${source}\`.${member} is not a worklet` }
      }
      if (["number", "string", "boolean"].includes(typeof value)) return {}
      return {
        unsafe: `\`${source}\`.${member} resolves to ${value === undefined ? "nothing" : typeof value}`,
      }
    }
    return {}
  }
  if (expr.type !== "Identifier") return {}
  const binding = call.scope.getBinding(expr.name)
  if (binding === undefined) return { unsafe: `the global \`${expr.name}\`` }
  if (seen.has(binding)) return {}
  seen.add(binding)
  if (binding.kind === "param") return {}
  if (binding.path.isFunctionDeclaration()) return { remoteOnly: true }
  const values = []
  if (binding.path.isVariableDeclarator()) {
    if (binding.path.node.id.type !== "Identifier") return {} // destructured
    if (binding.path.node.init) values.push(binding.path.node.init)
  }
  for (const violation of binding.constantViolations) {
    if (violation.isAssignmentExpression()) values.push(violation.node.right)
  }
  let remoteOnly = false
  for (let value of values) {
    while (value?.type === "AssignmentExpression") value = value.right
    if (isCacheRead(value) || isWorkletFactoryCall(value)) continue
    if (value.type === "NewExpression")
      return { unsafe: `a \`new ${value.callee.name ?? "…"}()\` instance` }
    if (
      value.type === "FunctionExpression" ||
      value.type === "ArrowFunctionExpression"
    ) {
      remoteOnly = true
      continue
    }
    if (value.type === "Identifier") {
      const inner = classifyCapture(call, value, resolveImport, seen)
      if (inner.unsafe) return inner
      remoteOnly ||= inner.remoteOnly === true
      continue
    }
    if (value.type === "CallExpression") {
      const callee = calleeName(value.callee)
      if (callee === "Date" || callee === "Symbol")
        return { unsafe: `a \`${callee}()\` value` }
      if (SHARED_HOOKS.has(callee)) continue
      // An opaque call result (a hook's return, a measured number): only its
      // use is checked — see `closureUses`.
      continue
    }
    const unsafe = containsUnsafe(value)
    if (unsafe) return { unsafe }
  }
  return remoteOnly ? { remoteOnly } : {}
}

let workletModules
function rendererImportResolver() {
  if (workletModules === undefined) {
    const imports = {
      "react-native": {
        PixelRatio: { get: () => 3 },
        StyleSheet: { hairlineWidth: 1 / 3, create: (value) => value },
        Platform: { OS: "ios" },
      },
      "react-native-reanimated": {},
      "react/compiler-runtime": { c: (size) => Array(size) },
      react: {},
      "@/features/calendar/data": { ...timeGrid },
    }
    workletModules = {
      "@/features/calendar/data": timeGrid,
      "./owned-calendar-geometry": evaluate(
        compile(path.join(rendererRoot, "owned-calendar-geometry.ts")),
        imports,
      ),
      "./owned-calendar-resize": evaluate(
        compile(path.join(rendererRoot, "owned-calendar-resize.ts")),
        imports,
      ),
    }
  }
  return (source, name) => workletModules[source]?.[name]
}

/** Source sites matched one-to-one with compiled worklets, plus every problem. */
function inspectRendererWorklets(fileName, source) {
  const file = path.join(rendererRoot, fileName)
  const sites = sourceWorkletSites(file, source)
  const worklets = inspectCompiledWorklets(
    file,
    rendererImportResolver(),
    source,
  )
  const problems = worklets.flatMap((worklet) => worklet.problems)
  const matched = sites.map((site) => {
    const found = worklets.filter(
      (worklet) => worklet.line === site.line && worklet.column === site.column,
    )
    if (found.length !== 1)
      problems.push(
        `${site.label} (line ${site.line}) compiled to ${found.length} worklets`,
      )
    return { ...site, worklet: found[0] }
  })
  for (const worklet of worklets) {
    if (!matched.some((site) => site.worklet === worklet))
      problems.push(
        `${worklet.name} (line ${worklet.line}) has no recognised source site`,
      )
  }
  const hashes = worklets.map((worklet) => worklet.hash)
  if (new Set(hashes).size !== hashes.length)
    problems.push(`${fileName}: duplicate worklet hashes`)
  return { sites: matched, worklets, problems }
}

function createRuntime(initialScale = 60, platform = "ios", pixelRatio = 3) {
  const registry = createMapperRegistry()
  // A shared value the installed mapper registry can subscribe to.
  function sharedValue(initial) {
    const listeners = new Map()
    let value = initial
    return {
      _isReanimatedSharedValue: true,
      get: () => value,
      set: (next) => {
        value = next
        for (const listener of listeners.values()) listener()
      },
      addListener: (id, listener) => listeners.set(id, listener),
      removeListener: (id) => listeners.delete(id),
      listeners,
    }
  }
  const pixelsPerHour = sharedValue(initialScale)
  const listeners = pixelsPerHour.listeners
  let styles = []
  let active = []
  let mapperId = 0
  const animatedStyles = new WeakSet()
  // useAnimatedStyle and useAnimatedProps share one native path: the updater
  // must be a compiled worklet, and its closure is the mapper's input list.
  function animated(updater) {
    assert.ok(
      updater.__closure,
      "Expo must compile the real callback into a worklet",
    )
    assert.equal(typeof updater.__workletHash, "number")
    const style = {}
    const entry = { updater, style, runs: 0 }
    animatedStyles.add(style)
    styles.push(entry)
    const id = ++mapperId
    active.push(id)
    // Matches useAnimatedStyle's native input selection, then lets the
    // installed mapper registry discover and subscribe to shared values.
    registry.start(
      id,
      () => {
        entry.runs++
        Object.assign(style, updater())
      },
      Object.values(updater.__closure),
    )
    return style
  }
  const reanimated = {
    __esModule: true,
    default: { View: "Animated.View", ScrollView: "Animated.ScrollView" },
    useAnimatedStyle: animated,
    useAnimatedProps: animated,
    useSharedValue: (initial) => sharedValue(initial),
  }
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const imports = {
    react: {
      createContext: (value) => ({ value }),
      memo: (component) => component,
      use: (context) => context.value,
      useEffect: () => {},
      useState: (value) => [
        typeof value === "function" ? value() : value,
        () => {},
      ],
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react/compiler-runtime": {
      c: (size) => Array(size).fill(Symbol.for("react.memo_cache_sentinel")),
    },
    "react-native": {
      View: "View",
      Pressable: "Pressable",
      Platform: { OS: platform },
      useWindowDimensions: () => ({ fontScale: 1 }),
      PixelRatio: { get: () => pixelRatio },
      StyleSheet: {
        create: (value) => value,
        hairlineWidth: 1 / pixelRatio,
        absoluteFill: {
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
        },
      },
    },
    "react-native-gesture-handler": { GestureDetector: "GestureDetector" },
    "react-native-reanimated": reanimated,
    "@/components/chrome": { useFloatingTabBarCover: () => 0 },
    "@/design": { ThemedText: "Text" },
    "@/features/calendar/data": {
      ...timeGrid,
      ...eventDate,
      formatHourStartLabel: (hour) => `${hour}:00`,
    },
    "@/features/event-checklists": { ChecklistProgressIndicator: "Checklist" },
    "@/theme": {
      useTheme: () => ({
        separator: "gray",
        primary: "blue",
        background: "white",
        backgroundElement: "white",
      }),
      Layout: { fabClearance: 96 },
      StateOpacity: { pressed: 0.65 },
      Spacing: { half: 2, one: 4 },
      TypeRamp: { captionSmall: { style: { lineHeight: 13 } } },
    },
    "./calendar-focus-observer": { __esModule: true, default: "FocusObserver" },
    "./owned-calendar-paging-log": {
      pagingLog: { mount: () => {}, settle: () => {} },
    },
  }
  imports["./owned-calendar-geometry"] = evaluate(
    compile(path.join(rendererRoot, "owned-calendar-geometry.ts")),
    imports,
  )
  imports["./tile-text"] = evaluate(
    compile(path.join(rendererRoot, "tile-text.ts")),
    imports,
  )
  const pagerSlot = evaluate(
    compile(path.join(rendererRoot, "owned-calendar-pager-slot.tsx")),
    imports,
  )
  imports["./owned-calendar-pager-slot"] = pagerSlot
  const page = evaluate(
    compile(path.join(rendererRoot, "owned-calendar-page.tsx"), [
      "CalendarTile",
      "CalendarTileVisual",
      "NowIndicator",
    ]),
    imports,
  )
  const canvas = evaluate(
    compile(path.join(rendererRoot, "owned-calendar-canvas.tsx"), [
      "HourLabel",
      "GridLine",
    ]),
    imports,
  )

  function expand(element) {
    if (element == null || typeof element !== "object") return element
    if (Array.isArray(element)) return element.map(expand)
    if (typeof element.type === "function")
      return expand(element.type(element.props))
    return {
      ...element,
      props: { ...element.props, children: expand(element.props.children) },
    }
  }
  function snapshot(element) {
    if (element == null || typeof element !== "object") return element
    if (Array.isArray(element)) return element.map(snapshot)
    const layout = {},
      animated = {}
    const flatten = (style) => {
      if (Array.isArray(style)) style.forEach(flatten)
      else if (style)
        Object.assign(animatedStyles.has(style) ? animated : layout, style)
    }
    flatten(element.props.style)
    return {
      ...element,
      layout: structuredClone(layout),
      animated: structuredClone(animated),
      props: { ...element.props, children: snapshot(element.props.children) },
    }
  }
  function reset() {
    active.forEach((id) => registry.stop(id))
    active = []
    styles = []
  }
  function render(Component, props) {
    reset()
    return expand(Component({ ...props, pixelsPerHour }))
  }
  return {
    page,
    canvas,
    geometry: imports["./owned-calendar-geometry"],
    pagerSlot,
    sharedValue,
    pixelsPerHour,
    render,
    reset,
    snapshot,
    listeners,
    get styles() {
      return styles
    },
  }
}

const fixture = (shape = "interval", startMinute = 600, endMinute = 660) => ({
  shape,
  startMinute,
  endMinute,
  startX: 0,
  endX: 1,
  key: "fixture",
  identity: { uid: "fixture" },
  accessibilityOrder: 0,
  accessibilityLabel: "Fixture",
  title: "Fixture",
  location: "Room",
  appearance: {
    surface: "red",
    foreground: "black",
    accent: "blue",
    outline: "gray",
    increasedContrast: false,
  },
})
const handlers = { registerTarget() {}, onEventPress() {}, onEventFocused() {} }

function children(node) {
  return [node?.props?.children]
    .flat(Infinity)
    .filter((child) => child && typeof child === "object")
}
function nodes(tree) {
  return [tree]
    .flat(Infinity)
    .filter(Boolean)
    .flatMap((node) => [node, ...children(node).flatMap(nodes)])
}
function find(tree, predicate) {
  const node = nodes(tree).find(predicate)
  assert.ok(node, "Expected rendered node")
  return node
}
function mix(layout, animation) {
  if (layout == null || typeof layout !== "object") return layout
  if (Array.isArray(layout))
    return layout.map((node, index) => mix(node, animation[index]))
  if (animation == null || typeof animation !== "object") return layout
  assert.equal(layout.type, animation.type)
  return {
    ...layout,
    animated: animation.animated,
    props: {
      ...layout.props,
      children: mix(layout.props.children, animation.props.children),
    },
  }
}
function paintedGeometry(tree) {
  const result = []
  function visit(node, parentY = 0, parentScale = 1) {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) {
      node.forEach((child) => visit(child, parentY, parentScale))
      return
    }
    const style = { ...node.layout, ...node.animated }
    const transforms = style.transform ?? []
    const translate = transforms.reduce(
      (value, item) => value + (item.translateY ?? 0),
      0,
    )
    const scale = transforms.reduce(
      (value, item) => value * (item.scaleY ?? 1),
      1,
    )
    const originAdjustment =
      style.transformOrigin === "top"
        ? 0
        : ((style.height ?? 0) / 2) * (1 - scale)
    const top =
      parentY + ((style.top ?? 0) + translate + originAdjustment) * parentScale
    const totalScale = scale * parentScale
    if (
      style.backgroundColor ||
      style.overflow === "hidden" ||
      node.type === "Text"
    ) {
      result.push({
        type: node.type,
        color: style.backgroundColor,
        top,
        height:
          style.height === undefined ? undefined : style.height * totalScale,
        textScale: node.type === "Text" ? totalScale : undefined,
      })
    }
    children(node).forEach((child) => visit(child, top, totalScale))
  }
  visit(tree)
  return result
}

module.exports = {
  RENDERER_WORKLET_FILES,
  inspectRendererWorklets,
  createRuntime,
  fixture,
  handlers,
  find,
  mix,
  paintedGeometry,
}
