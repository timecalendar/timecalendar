import type { SchoolGroupNode } from "@/features/school-selection/data"

export type VisibleNode = { node: SchoolGroupNode; depth: number }

// The rows on screen: every root node, then each expanded branch's children
// directly under it, so the hierarchy expands inline instead of appending a
// section per branch at the bottom. Iterative push avoids intermediate flatMap
// array allocations on large ADE trees.
export function visibleNodes(
  nodes: readonly SchoolGroupNode[],
  expanded: ReadonlySet<string>,
): VisibleNode[] {
  const result: VisibleNode[] = []
  if (nodes.length === 0) return result
  const stack: {
    list: readonly SchoolGroupNode[]
    index: number
    depth: number
  }[] = [{ list: nodes, index: 0, depth: 0 }]
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!
    if (frame.index >= frame.list.length) {
      stack.pop()
      continue
    }
    const node = frame.list[frame.index]!
    frame.index += 1
    result.push({ node, depth: frame.depth })
    if (node.children.length > 0 && expanded.has(node.value)) {
      stack.push({
        list: node.children,
        index: 0,
        depth: frame.depth + 1,
      })
    }
  }
  return result
}

export function subtreeValues(root: SchoolGroupNode): string[] {
  const values: string[] = []
  const stack: SchoolGroupNode[] = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    values.push(node.value)
    for (let i = node.children.length - 1; i >= 0; i -= 1) {
      stack.push(node.children[i]!)
    }
  }
  return values
}
