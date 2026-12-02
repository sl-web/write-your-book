"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { countWords } from "@/lib/prose";
import type { PMNode } from "@/lib/prose";
import { clockTime } from "@/lib/format";

export type SaveState = "saved" | "saving" | "dirty" | "offline";

type Conflict = { local: PMNode; server: { content: PMNode; revision: number } } | null;

type Props = {
  chapterId: string;
  bookId: string;
  title: string;
  intent: string | null;
  reloadToken: number;
  saveState: SaveState;
  onTitle: (t: string) => void;
  onIntent: (t: string) => void;
  onWords: (words: number) => void;
  onSaveState: (s: SaveState) => void;
  onSnapshotHint: (msg: string) => void;
};

export function EditorPane(props: Props) {
  const { chapterId, reloadToken, onWords, onSaveState } = props;
  const [doc, setDoc] = useState<{ content: PMNode; revision: number; updatedAt: string; wordCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveWords, setLiveWords] = useState(0);

  useEffect(() => {
    let alive = true;
    setDoc(null);
    setError(null);
    fetch(`/api/chapters/${chapterId}/doc`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (!j.ok) throw new Error(j.message ?? "加载失败");
        setDoc(j.data);
        setLiveWords(j.data.wordCount);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [chapterId, reloadToken]);

  if (error) {
    return (
      <section className="editor-col">
        <div className="editor-empty">
          <div className="glyph">!</div>
          <p>{error}</p>
        </div>
      </section>
    );
  }

  if (!doc) {
    return (
      <section className="editor-col">
        <div className="editor-empty">
          <p style={{ color: "var(--ink-3)" }}>正在打开这一章…</p>
        </div>
      </section>
    );
  }

  return (
    <section className="editor-col">
      <div className="editor-inner">
        <input
          className="ch-title"
          value={props.title}
          placeholder="未命名章节"
          onChange={(e) => props.onTitle(e.target.value)}
        />
        <div className="ch-meta">
          <span style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{liveWords} 字</span>
          <span>·</span>
          <span>最后保存 {clockTime(doc.updatedAt)}</span>
        </div>

        <div className="intent-row">
          <span className="intent-label">本章要证明</span>
          <input
            className="ch-intent"
            value={props.intent ?? ""}
            placeholder="一句话。写不出来，说明这一章可以删。"
            onChange={(e) => props.onIntent(e.target.value)}
          />
        </div>

        <TiptapEditor
          key={`${chapterId}:${reloadToken}`}
          chapterId={chapterId}
          bookId={props.bookId}
          title={props.title}
          initial={doc.content}
          initialRevision={doc.revision}
          initialUpdatedAt={doc.updatedAt}
          onWords={(n) => {
            setLiveWords(n);
            onWords(n);
          }}
          onSaveState={onSaveState}
          onSnapshotHint={props.onSnapshotHint}
          saveState={props.saveState}
        />
      </div>
    </section>
  );
}

function textOf(node: PMNode): string {
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(textOf).join("");
}

function TiptapEditor({
  chapterId,
  bookId,
  title,
  initial,
  initialRevision,
  initialUpdatedAt,
  onWords,
  onSaveState,
  onSnapshotHint,
}: {
  chapterId: string;
  bookId: string;
  title: string;
  initial: PMNode;
  initialRevision: number;
  initialUpdatedAt: string;
  onWords: (n: number) => void;
  onSaveState: (s: SaveState) => void;
  onSnapshotHint: (msg: string) => void;
  saveState: SaveState;
}) {
  const latest = useRef<PMNode>(initial);
  const revision = useRef(initialRevision);
  const dirty = useRef(false);
  const seq = useRef(0);
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [conflict, setConflict] = useState<Conflict>(null);
  const [empty, setEmpty] = useState(true);
  const [draftFound, setDraftFound] = useState<{ content: PMNode; at: number } | null>(null);
  const draftKey = `wb:draft:${chapterId}`;
  const flushRef = useRef<(reason: string) => void>(() => {});

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } })],
    content: initial,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "tiptap", spellcheck: "false" },
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON() as PMNode;
      latest.current = json;
      seq.current += 1;
      dirty.current = true;
      onSaveState("dirty");
      setEmpty(editor.isEmpty);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flushRef.current("debounce"), 2000);
      if (wordTimer.current) clearTimeout(wordTimer.current);
      wordTimer.current = setTimeout(() => {
        onWords(countWords(editor.getText()));
      }, 350);
    },
    onCreate: ({ editor }) => setEmpty(editor.isEmpty),
  });

  const flush = useCallback(
    async (reason: string) => {
      if (!dirty.current || inflight.current) return;
      inflight.current = true;
      const sentSeq = seq.current;
      const payload = latest.current;
      onSaveState("saving");
      try {
        const res = await fetch(`/api/chapters/${chapterId}/doc`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: payload, baseRevision: revision.current }),
        });
        if (res.status === 409) {
          const j = await res.json();
          setConflict({ local: payload, server: j.server });
          onSaveState("dirty");
          return;
        }
        if (!res.ok) throw new Error("save failed");
        const j = await res.json();
        revision.current = j.data.revision;
        localStorage.removeItem(draftKey);
        if (seq.current === sentSeq) {
          dirty.current = false;
          onSaveState("saved");
        } else {
          onSaveState("dirty");
          timer.current = setTimeout(() => flush("resave"), 500);
        }
      } catch {
        onSaveState("offline");
        try {
          localStorage.setItem(
            draftKey,
            JSON.stringify({ content: payload, at: Date.now() }),
          );
        } catch {
          /* 存储满时放弃本地兜底，服务端快照仍在 */
        }
      } finally {
        inflight.current = false;
      }
    },
    [chapterId, draftKey, onSaveState],
  );

  flushRef.current = (reason: string) => void flush(reason);

  useEffect(() => {
    const interval = setInterval(() => {
      if (dirty.current) flush("interval");
    }, 15000);

    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current) flush("hidden");
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        flush("manual");
        onSnapshotHint("已保存");
      }
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", beforeUnload);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", beforeUnload);
      if (timer.current) clearTimeout(timer.current);
      if (dirty.current) {
        fetch(`/api/chapters/${chapterId}/doc`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: latest.current, baseRevision: revision.current }),
          keepalive: true,
        }).catch(() => {});
        try {
          localStorage.setItem(draftKey, JSON.stringify({ content: latest.current, at: Date.now() }));
        } catch {}
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush, chapterId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.content && parsed.at > new Date(initialUpdatedAt).getTime()) {
        setDraftFound(parsed);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function keepLocal() {
    if (!conflict) return;
    const res = await fetch(`/api/chapters/${chapterId}/doc`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: conflict.local,
        baseRevision: conflict.server.revision,
      }),
    });
    if (res.ok) {
      const j = await res.json();
      revision.current = j.data.revision;
      dirty.current = false;
      onSaveState("saved");
      onSnapshotHint("已用本地版本覆盖");
    }
    setConflict(null);
  }

  function useCloud() {
    if (!conflict) return;
    editor?.commands.setContent(conflict.server.content);
    revision.current = conflict.server.revision;
    latest.current = conflict.server.content;
    dirty.current = false;
    onSaveState("saved");
    setConflict(null);
    onSnapshotHint("已载入云端版本");
  }

  async function saveCopy() {
    if (!conflict) return;
    const res = await fetch("/api/chapters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookId, title: `${title}（冲突副本）` }),
    });
    const j = await res.json();
    if (j.ok) {
      const chId = j.data.id;
      await fetch(`/api/chapters/${chId}/doc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: conflict.local, baseRevision: 1 }),
      });
      onSnapshotHint("已另存为「冲突副本」，刷新后可见");
      setConflict(null);
    }
  }

  return (
    <>
      {draftFound ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            border: "1px solid #f0d9c9",
            background: "#fdf7f1",
            borderRadius: 8,
            padding: "8px 12px",
            marginBottom: 18,
            fontSize: 12.5,
            color: "#7a4a2c",
          }}
        >
          <span style={{ flex: 1 }}>
            发现本地草稿（{clockTime(new Date(draftFound.at).toISOString())}），可能是上次断网或强制关闭留下的。
          </span>
          <button
            className="btn sm"
            onClick={() => {
              editor?.commands.setContent(draftFound.content);
              latest.current = draftFound.content;
              dirty.current = true;
              seq.current += 1;
              onSaveState("dirty");
              flush("draft-restore");
              setDraftFound(null);
            }}
          >
            恢复草稿
          </button>
          <button
            className="btn sm ghost"
            onClick={() => {
              localStorage.removeItem(draftKey);
              setDraftFound(null);
            }}
          >
            丢弃
          </button>
        </div>
      ) : null}

      <div className="manuscript" style={{ position: "relative" }}>
        {empty ? (
          <div className="editor-hint" style={{ top: 6, left: 0 }}>
            从这一章要证明的那句话开始写……
          </div>
        ) : null}
        <EditorContent editor={editor} />
      </div>

      {conflict ? (
        <Modal
          title="这一章有更新的版本"
          desc="另一个标签页或设备刚刚保存过。选一个保留，不会静默覆盖任何一边。"
          onClose={() => setConflict(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setConflict(null)}>
                稍后处理
              </button>
              <button className="btn" onClick={saveCopy}>
                另存副本
              </button>
              <button className="btn" onClick={useCloud}>
                用云端
              </button>
              <button className="btn primary" onClick={keepLocal}>
                保留本地
              </button>
            </>
          }
        >
          <div>
            <div className="label" style={{ marginBottom: 6 }}>
              云端版本（{conflict.server.revision} 版）
            </div>
            <div className="conflict-preview">
              {textOf(conflict.server.content).slice(0, 600) || "（空）"}
            </div>
          </div>
          <div>
            <div className="label" style={{ marginBottom: 6 }}>
              本地版本（未保存）
            </div>
            <div className="conflict-preview">
              {textOf(conflict.local).slice(0, 600) || "（空）"}
            </div>
          </div>
          <div className="hint" style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
            提示：选「另存副本」会把本地内容写成新的一章，两边都不丢。
          </div>
        </Modal>
      ) : null}
    </>
  );
}
