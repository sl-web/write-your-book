"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Chapter, ChapterStatus } from "@/lib/types";
import { buildTree, flattenTree, type TreeNode } from "@/lib/tree";

const NEXT_STATUS: Record<ChapterStatus, ChapterStatus> = {
  DRAFT: "TODO",
  TODO: "DONE",
  DONE: "DRAFT",
};

type Props = {
  chapters: Chapter[];
  activeId: string | null;
  todayWords: number;
  onSelect: (id: string) => void;
  onCreate: (parentId: string | null, afterId: string | null) => void;
  onMove: (id: string, parentId: string | null, afterId: string | null) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onStatus: (id: string, status: ChapterStatus) => void;
};

export function ChapterTree({
  chapters,
  activeId,
  todayWords,
  onSelect,
  onCreate,
  onMove,
  onRename,
  onDelete,
  onStatus,
}: Props) {
  const tree = useMemo(() => buildTree(chapters), [chapters]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const totals = useMemo(() => {
    const total = chapters.reduce((s, c) => s + c.wordCount, 0);
    const done = chapters.filter((c) => c.status === "DONE").length;
    return { total, done };
  }, [chapters]);

  function rowsOf(nodes: TreeNode[], depth = 0): Array<{ node: TreeNode; depth: number }> {
    const out: Array<{ node: TreeNode; depth: number }> = [];
    for (const n of nodes) {
      out.push({ node: n, depth });
      if (!collapsed.has(n.id)) out.push(...rowsOf(n.children, depth + 1));
    }
    return out;
  }

  const rows = rowsOf(tree);

  const byId = useMemo(() => {
    const m = new Map<string, Chapter & { children: TreeNode[] }>();
    flattenTree(tree).forEach((n) => m.set(n.id, n));
    return m;
  }, [tree]);

  const prevSibling = (node: TreeNode) => {
    const sibs = node.parentId ? byId.get(node.parentId)?.children ?? [] : tree;
    const idx = sibs.findIndex((s) => s.id === node.id);
    return idx > 0 ? sibs[idx - 1] : null;
  };

  function openMenu(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ id, x: Math.min(r.left, window.innerWidth - 210), y: r.bottom + 4 });
  }

  function commitRename() {
    if (editingId && draftTitle.trim()) onRename(editingId, draftTitle.trim());
    setEditingId(null);
  }

  return (
    <aside className="tree-col">
      <div className="tree-head">
        <span className="label">目录 · {chapters.length} 节</span>
        <div style={{ display: "flex", gap: 2 }}>
          <button className="icon-btn" title="新建章节" onClick={() => onCreate(null, null)}>
            ＋
          </button>
        </div>
      </div>

      <div
        className="tree-scroll"
        onClick={() => setMenu(null)}
        onDragOver={(e) => {
          if (!dragId) return;
          e.preventDefault();
        }}
        onDrop={(e) => {
          if (!dragId) return;
          e.preventDefault();
          if (overId === null) onMove(dragId, null, null);
          setDragId(null);
          setOverId(null);
        }}
      >
        {rows.length === 0 ? (
          <div className="tree-empty">
            还没有章节。
            <br />
            用结构模板建书会一次生成 3—8 章，也可以从上面 ＋ 开始。
          </div>
        ) : null}

        {rows.map(({ node, depth }) => {
          const active = node.id === activeId;
          const hasChildren = node.children.length > 0;
          const isCollapsed = collapsed.has(node.id);
          return (
            <div
              key={node.id}
              className={`tree-row ${active ? "on" : ""} ${dragId === node.id ? "dragging" : ""} ${
                overId === node.id && dragId && dragId !== node.id ? "drag-over" : ""
              }`}
              style={{ paddingLeft: 7 + depth * 17 }}
              draggable
              onDragStart={(e) => {
                setDragId(node.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", node.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              onDragOver={(e) => {
                if (!dragId || dragId === node.id) return;
                e.preventDefault();
                e.stopPropagation();
                setOverId(node.id);
              }}
              onDragLeave={() => setOverId((v) => (v === node.id ? null : v))}
              onDrop={(e) => {
                if (!dragId || dragId === node.id) return;
                e.preventDefault();
                e.stopPropagation();
                onMove(dragId, node.parentId, node.id);
                setDragId(null);
                setOverId(null);
              }}
              onClick={() => onSelect(node.id)}
            >
              <span className="grip" aria-hidden>
                ⋮⋮
              </span>

              {hasChildren ? (
                <button
                  className="icon-btn"
                  style={{ width: 14, height: 14, fontSize: 9 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    const s = new Set(collapsed);
                    s.has(node.id) ? s.delete(node.id) : s.add(node.id);
                    setCollapsed(s);
                  }}
                >
                  {isCollapsed ? "▸" : "▾"}
                </button>
              ) : (
                <span style={{ width: 14, flex: "0 0 14px" }} />
              )}

              <button
                className={`dot-status ${node.status}`}
                title={`状态：${node.status === "DRAFT" ? "草稿" : node.status === "TODO" ? "待改" : "定稿"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatus(node.id, NEXT_STATUS[node.status]);
                }}
              />

              {editingId === node.id ? (
                <input
                  autoFocus
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: "1px solid var(--accent-2)",
                    borderRadius: 4,
                    padding: "2px 4px",
                    fontSize: 12.5,
                    background: "#fff",
                    outline: "none",
                  }}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={commitRename}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRename();
                    if (e.key === "Escape") setEditingId(null);
                  }}
                />
              ) : (
                <span
                  className="t"
                  style={depth === 0 ? { fontWeight: 500 } : undefined}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingId(node.id);
                    setDraftTitle(node.title);
                  }}
                  title={node.title}
                >
                  {node.title}
                </span>
              )}

              {node.wordCount > 0 ? <span className="w">{node.wordCount}</span> : null}

              <button className="more" onClick={(e) => openMenu(e, node.id)} title="更多">
                ⋯
              </button>
            </div>
          );
        })}

        {dragId ? (
          <div
            className="tree-empty"
            style={{ textAlign: "center", borderTop: "1px dashed var(--line-strong)", marginTop: 8 }}
            onDragOver={(e) => {
              e.preventDefault();
              setOverId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMove(dragId, null, null);
              setDragId(null);
            }}
          >
            放到这里 → 移到顶层末尾
          </div>
        ) : null}
      </div>

      <div className="tree-foot">
        <span>
          全书 <b>{totals.total.toLocaleString("zh-CN")}</b> 字
        </span>
        <span>
          今日 <b>+{todayWords.toLocaleString("zh-CN")}</b>
        </span>
      </div>

      {menu ? (
        <div
          ref={menuRef}
          className="menu"
          style={{ position: "fixed", left: menu.x, top: menu.y, right: "auto", minWidth: 188 }}
        >
          <button
            onClick={() => {
              const n = byId.get(menu.id);
              if (n) onCreate(n.id, null);
              setMenu(null);
            }}
            disabled={(byId.get(menu.id)?.depth ?? 0) >= 2}
          >
            <span>新建子章节</span>
            <span style={{ color: "var(--ink-3)", fontSize: 11 }}>
              {(byId.get(menu.id)?.depth ?? 0) >= 2 ? "已是最深" : "⌘↩"}
            </span>
          </button>
          <button
            onClick={() => {
              const n = byId.get(menu.id);
              if (n) {
                const parent = n.parentId ? byId.get(n.parentId) : null;
                onMove(n.id, parent?.parentId ?? null, parent?.id ?? null);
              }
              setMenu(null);
            }}
            disabled={!byId.get(menu.id)?.parentId}
          >
            <span>提升一级</span>
          </button>
          <button
            onClick={() => {
              const n = byId.get(menu.id);
              const prev = n ? prevSibling(n) : null;
              if (n && prev && prev.depth < 2) onMove(n.id, prev.id, null);
              setMenu(null);
            }}
            disabled={(() => {
              const n = byId.get(menu.id);
              const prev = n ? prevSibling(n) : null;
              return !n || !prev || n.depth >= 2;
            })()}
          >
            <span>降为上一章的子节</span>
          </button>
          <div className="divider" style={{ margin: "4px 0" }} />
          <button
            style={{ color: "var(--danger)" }}
            onClick={() => {
              const n = byId.get(menu.id);
              if (n && window.confirm(`删除「${n.title}」及其所有子章节与快照？此操作不可撤销。`)) {
                onDelete(n.id);
              }
              setMenu(null);
            }}
          >
            <span>删除章节</span>
          </button>
        </div>
      ) : null}
    </aside>
  );
}
