import { generateKeyBetween } from "fractional-indexing";

export function keyBetween(prev?: string | null, next?: string | null): string {
  return generateKeyBetween(prev ?? null, next ?? null);
}

/**
 * 统一入口：给定同级节点（必须已按 orderKey 升序）与插入锚点，返回新 key。
 * 注意：入参是仓储层映射后的 Chapter（camelCase），不是数据库原始行。
 */
export function keyAfter(
  siblings: Array<{ id: string; orderKey: string }>,
  afterId?: string | null,
): string {
  if (!afterId) {
    return keyBetween(siblings.at(-1)?.orderKey ?? null, null);
  }
  const idx = siblings.findIndex((s) => s.id === afterId);
  if (idx === -1) return keyBetween(siblings.at(-1)?.orderKey ?? null, null);
  return keyBetween(siblings[idx].orderKey, siblings[idx + 1]?.orderKey ?? null);
}
