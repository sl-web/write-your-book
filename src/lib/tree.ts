import type { Chapter } from "./repo";

export type TreeNode = Chapter & { children: TreeNode[] };

export function buildTree(chapters: Chapter[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  for (const c of chapters) map.set(c.id, { ...c, children: [] });

  const roots: TreeNode[] = [];
  for (const c of chapters) {
    const node = map.get(c.id)!;
    if (c.parentId && map.has(c.parentId)) map.get(c.parentId)!.children.push(node);
    else roots.push(node);
  }
  const sortRec = (list: TreeNode[]) => {
    list.sort((a, b) => (a.orderKey < b.orderKey ? -1 : a.orderKey > b.orderKey ? 1 : 0));
    list.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

export function flattenTree(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (list: TreeNode[]) => {
    for (const n of list) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

export function visibleOrder(nodes: TreeNode[]): string[] {
  return flattenTree(nodes).map((n) => n.id);
}
