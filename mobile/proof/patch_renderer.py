"""The React renderer that counts, in place of the one of a release. Proof only.
Usage: patch_renderer.py REACT_NATIVE_FOLDER"""
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve() / "Libraries/Renderer"


def edit(file, *pairs):
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f"{file.name}: {text.count(old)} times {old!r}")
        text = text.replace(old, new)
    file.unlink()  # The store of pnpm has the same file.
    file.write_text(text)


edit(root / "shims/ReactFabric.js", ("ReactFabric-prod", "ReactFabric-profiling"))
ui = "reactPrivateInterface.fabricUIManager."
timed = lambda name, method: f'__timed("{name}", "{method}")'
methods = {"createNode": "node:create", "cloneNodeWithNewChildren": "node:clone", "cloneNodeWithNewChildrenAndProps": "node:clone",
           "cloneNodeWithNewProps": "node:clone", "completeRoot": "commit:layout"}
file = root / "implementations/ReactFabric-profiling.js"
edit(file,
     ('  supportsUserTiming =\n    "undefined" !== typeof console &&', '  supportsUserTiming =\n    false &&'),
     ("var createNode = " + ui + "createNode,",
      'function __timed(name, method) {\n  var ui = reactPrivateInterface.fabricUIManager, work = ui[method];\n'
      '  return function () {\n    var args = arguments;\n'
      '    return globalThis.__spent ? globalThis.__spent(name, function () { return work.apply(ui, args); }) : work.apply(ui, args);\n  };\n}\n'
      f'var createNode = {timed("node:create", "createNode")},'),
     *[(f"{ui}{m},", timed(n, m) + ",") for m, n in methods.items() if m != "createNode"])
