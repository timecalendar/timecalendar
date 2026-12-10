const path = require("node:path")

// Rule rationale: docs/mobile/architecture-book/lint-format.md (feature-module
// boundaries, ADR 014 / golden-path.md "Seam conventions" + "Barrel
// discipline"). Replaces eslint-plugin-boundaries, which needed the TypeScript
// import resolver to classify an `@/` import and silently passed without it.
//
// This rule classifies by path, no resolver: `@/x` is `src/x`, and `./x` is
// resolved against the importing file. That is sound because `../` imports are
// banned (no-restricted-imports), so the alias is the only way to cross
// directories.
//
// Elements (a file is the first one it matches):
//   feature-sublayer  src/features/<feature>/<layer>/**
//   feature-barrel    src/features/<feature>/* (index.ts and loose files)
//   generated-api     src/api/generated/**
//   db-seam           src/db/**
//   route             src/app/**
//   component         src/components/**
//   design            src/design/**
//
// Boundaries:
//   B-1  only a feature's data/ sublayer may import @/api/generated or @/db.
//   B-2  a feature sublayer must not import its own feature barrel (cycle).
//   B-3  routes and src/components/ never import @/api/generated or @/db;
//        the root layout may import the startup migration runner (@/db/migrate).
//   B-7  src/design/ imports no feature, route, @/api/generated or @/db.
//   B-4 (infra → settings prefs) is allowed by having no rule.

const ROOT = path.resolve(__dirname, "..", "..")

const MESSAGES = {
  b1: "B-1: only a feature's data/ sublayer may import @/api/generated or @/db — wrap the seam in data/ and re-export (golden-path.md → Seam conventions).",
  b2: "B-2: a feature sublayer must not import its own feature barrel (cycle) — import the sibling sub-barrel directly (golden-path.md → Barrel discipline).",
  b3: "B-3: screens/routes must consume a feature through its barrel, not @/api/generated or @/db directly (golden-path.md → Seam conventions).",
  b7: "B-7: src/design/ may not import features, routes, @/api/generated or @/db — it consumes shared seams such as @/theme, @/components/chrome, @/i18n and @/hooks (lint-format.md → Design layer).",
}

const stripExtension = (file) => file.replace(/\.[cm]?[jt]sx?$/, "")

// Returns the element a src-relative path (no extension) belongs to.
function classify(srcPath, { isFile }) {
  const parts = srcPath.split("/")
  switch (parts[0]) {
    case "features": {
      if (parts.length < 2) return null
      const feature = parts[1]
      // A file path whose third segment is a directory sits in a sublayer;
      // for an import target, any deeper path names a sublayer module.
      const inSublayer = isFile ? parts.length >= 4 : parts.length >= 3
      if (inSublayer && !(parts.length === 3 && parts[2] === "index")) {
        return { type: "feature-sublayer", feature, layer: parts[2] }
      }
      return {
        type: "feature-barrel",
        feature,
        internalPath: parts.slice(2).join("/") || "index",
      }
    }
    case "api":
      return parts[1] === "generated" ? { type: "generated-api" } : null
    case "db":
      return { type: "db-seam", internalPath: parts.slice(1).join("/") }
    case "app":
      return { type: "route" }
    case "components":
      return { type: "component" }
    case "design":
      return { type: "design" }
    default:
      return null
  }
}

// Maps an import specifier to a src-relative path, or null outside src/.
function targetSrcPath(specifier, fromAbsolute) {
  if (specifier === "@" || specifier.startsWith("@/")) {
    return specifier.slice(2)
  }
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const absolute = path.resolve(path.dirname(fromAbsolute), specifier)
    const relative = path.relative(path.join(ROOT, "src"), absolute)
    if (relative.startsWith("..") || path.isAbsolute(relative)) return null
    return stripExtension(relative.split(path.sep).join("/"))
  }
  return null
}

const isDataSeam = (target) =>
  target.type === "generated-api" || target.type === "db-seam"

function violation(from, target) {
  let message = null
  if (
    from.type === "feature-sublayer" &&
    from.layer !== "data" &&
    isDataSeam(target)
  ) {
    message = "b1"
  }
  if (
    (from.type === "component" || from.type === "route") &&
    isDataSeam(target)
  ) {
    message = "b3"
  }
  if (
    from.type === "route" &&
    target.type === "db-seam" &&
    target.internalPath === "migrate"
  ) {
    message = null
  }
  if (
    from.type === "design" &&
    (isDataSeam(target) ||
      target.type === "feature-sublayer" ||
      target.type === "feature-barrel" ||
      target.type === "route")
  ) {
    message = "b7"
  }
  if (
    from.type === "feature-sublayer" &&
    target.type === "feature-barrel" &&
    target.feature === from.feature &&
    target.internalPath === "index"
  ) {
    message = "b2"
  }
  return message
}

module.exports = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Enforce the feature-module import boundaries B-1, B-2, B-3 and B-7.",
    },
    schema: [],
    messages: MESSAGES,
  },
  create(context) {
    const filename = path.resolve(ROOT, context.filename)
    const fromRelative = path.relative(path.join(ROOT, "src"), filename)
    if (fromRelative.startsWith("..") || path.isAbsolute(fromRelative)) {
      return {}
    }
    const from = classify(
      stripExtension(fromRelative.split(path.sep).join("/")),
      { isFile: true },
    )
    if (from === null) return {}

    function check(source) {
      if (!source || typeof source.value !== "string") return
      const srcPath = targetSrcPath(source.value, filename)
      if (srcPath === null) return
      const target = classify(srcPath, { isFile: false })
      if (target === null) return
      const messageId = violation(from, target)
      if (messageId) context.report({ node: source, messageId })
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) =>
        node.source.type === "Literal" && check(node.source),
    }
  },
}
