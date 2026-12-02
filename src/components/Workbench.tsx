"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChapterTree } from "./ChapterTree";
import { Modal } from "./Modal";
import { EditorPane, type SaveState } from "./EditorPane";
import { RightDrawer } from "./RightDrawer";
import type { Book, Chapter, ChapterStatus, DayStat, Stats } from "@/lib/types";
import { fmtNum, pct } from "@/lib/format";

type Props = {
  book: Book;
  chapters: Chapter[];
  stats: Stats;
  days: DayStat[];
};

const SAVE_TEXT: Record<SaveState, string> = {
  saved: "已保存",
  saving: "保存中",
  dirty: "未保存",
  offline: "已存本地草稿",
};

export function Workbench({ book, chapters: initial, stats, days }: Props) {
  const router = useRouter();
  const [chapters, setChapters] = useState<Chapter[]>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const withText = initial.find((c) => c.wordCount > 0);
    return (withText ?? initial[0])?.id ?? null;
  });
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [toast, setToast] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: book.title,
    subtitle: book.subtitle ?? "",
    audience: book.audience ?? "",
    promise: book.promise ?? "",
    targetWords: book.targetWords,
    deadline: book.deadline ? book.deadline.slice(0, 10) : "",
  });
  const patchTimers = useRef<
    Map<string, { patch: Record<string, any>; timer: ReturnType<typeof setTimeout> }>
  >(new Map());

  useEffect(() => {
    setChapters(initial);
  }, [initial]);

  const selected = useMemo(
    () => chapters.find((c) => c.id === selectedId) ?? null,
    [chapters, selectedId],
  );

  const totalWords = useMemo(() => chapters.reduce((s, c) => s + c.wordCount, 0), [chapters]);
  const percent = pct(totalWords, book.targetWords);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  function patchLocal(id: string, patch: Partial<Chapter>) {
    setChapters((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function patchRemote(id: string, patch: Partial<Chapter>, delay = 500) {
    const entry = patchTimers.current.get(id) ?? { patch: {}, timer: null as any };
    // 合并同一章节的连续改动（意图、摘要、目标字数可能交替编辑），只发一次
    entry.patch = { ...entry.patch, ...patch };
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = setTimeout(async () => {
      const body = entry.patch;
      patchTimers.current.delete(id);
      try {
        await fetch(`/api/chapters/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch {
        setToast("改动未同步到服务端，检查网络连接");
      }
    }, delay);
    patchTimers.current.set(id, entry);
  }

  function onTitle(value: string) {
    if (!selected) return;
    patchLocal(selected.id, { title: value });
    patchRemote(selected.id, { title: value }, 600);
  }

  function onIntent(value: string) {
    if (!selected) return;
    patchLocal(selected.id, { intent: value });
    patchRemote(selected.id, { intent: value }, 600);
  }

  function onWords(words: number) {
    if (!selected) return;
    if (selected.wordCount === words) return;
    patchLocal(selected.id, { wordCount: words });
  }

  function onDrawerPatch(patch: Partial<Chapter>) {
    if (!selected) return;
    patchLocal(selected.id, patch);
    patchRemote(selected.id, patch, 700);
  }

  async function createChapter(parentId: string | null, afterId: string | null) {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch("/api/chapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id, parentId, afterId }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.message);
      setSelectedId(j.data.id);
      router.refresh();
      setToast("已新建章节");
    } catch (e: any) {
      setToast(e.message ?? "新建失败");
    } finally {
      setCreating(false);
    }
  }

  async function moveChapter(id: string, parentId: string | null, afterId: string | null) {
    try {
      const res = await fetch(`/api/chapters/${id}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId, afterId }),
      });
      const j = await res.json();
      if (!j.ok) {
        setToast(j.message ?? "移动失败");
        return;
      }
      router.refresh();
    } catch {
      setToast("移动失败，检查网络");
    }
  }

  async function renameChapter(id: string, title: string) {
    patchLocal(id, { title });
    await fetch(`/api/chapters/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    router.refresh();
  }

  async function deleteChapter(id: string) {
    const res = await fetch(`/api/chapters/${id}`, { method: "DELETE" });
    const j = await res.json();
    if (!j.ok) {
      setToast(j.message ?? "删除失败");
      return;
    }
    if (selectedId === id) {
      const next = chapters.find((c) => c.id !== id);
      setSelectedId(next?.id ?? null);
    }
    router.refresh();
    setToast("已删除");
  }

  async function setStatus(id: string, status: ChapterStatus) {
    patchLocal(id, { status });
    await fetch(`/api/chapters/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    router.refresh();
  }

  async function restore(snapshotId: string) {
    if (!selected) return;
    const res = await fetch(`/api/chapters/${selected.id}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshotId }),
    });
    const j = await res.json();
    if (!j.ok) {
      setToast(j.message ?? "恢复失败");
      return;
    }
    setReloadToken((n) => n + 1);
    router.refresh();
    setToast("已恢复到该版本");
  }

  return (
    <div className="wb">
      <header className="wb-top">
        <Link href="/books" className="back">
          ← 书架
        </Link>
        <div className="divider" style={{ width: 1, height: 18 }} />
        <div className="wb-book">
          <h1>{book.title}</h1>
          <span className="num">
            {fmtNum(totalWords)} / {fmtNum(book.targetWords)} 字 · {percent}%
          </span>
        </div>

        <div className="grow" />

        <button
          className="btn ghost"
          onClick={() => {
            setForm({
              title: book.title,
              subtitle: book.subtitle ?? "",
              audience: book.audience ?? "",
              promise: book.promise ?? "",
              targetWords: book.targetWords,
              deadline: book.deadline ? book.deadline.slice(0, 10) : "",
            });
            setSettingsOpen(true);
          }}
          title="编辑立项信息"
        >
          立项
        </button>

        <span className={`save-state ${saveState}`}>
          <span className="dot" />
          {SAVE_TEXT[saveState]}
        </span>

        <div className="menu-wrap">
          <button className="btn" onClick={() => setExportOpen((v) => !v)}>
            导出 ▾
          </button>
          {exportOpen ? (
            <>
              <div
                style={{ position: "fixed", inset: 0, zIndex: 25 }}
                onClick={() => setExportOpen(false)}
              />
              <div className="menu">
                <a className="mi" href={`/api/books/${book.id}/export?format=docx`} download>
                  <span>Word（含目录）</span>
                  <span className="mi-hint">.docx</span>
                </a>
                <a className="mi" href={`/api/books/${book.id}/export?format=md`} download>
                  <span>Markdown</span>
                  <span className="mi-hint">.md</span>
                </a>
                <a className="mi" href={`/api/books/${book.id}/export?format=txt`} download>
                  <span>纯文本</span>
                  <span className="mi-hint">.txt</span>
                </a>
                <div className="tip">
                  Word 打开后按 Ctrl+A 再 F9 刷新目录页码。数据不锁定，随时可全量导出。
                </div>
              </div>
            </>
          ) : null}
        </div>
      </header>

      <div className="wb-main">
        <ChapterTree
          chapters={chapters}
          activeId={selectedId}
          todayWords={stats.todayWords}
          onSelect={setSelectedId}
          onCreate={createChapter}
          onMove={moveChapter}
          onRename={renameChapter}
          onDelete={deleteChapter}
          onStatus={setStatus}
        />

        {selected ? (
          <EditorPane
            key={selected.id}
            chapterId={selected.id}
            bookId={book.id}
            title={selected.title}
            intent={selected.intent}
            reloadToken={reloadToken}
            saveState={saveState}
            onTitle={onTitle}
            onIntent={onIntent}
            onWords={onWords}
            onSaveState={setSaveState}
            onSnapshotHint={setToast}
          />
        ) : (
          <section className="editor-col">
            <div className="editor-empty">
              <div className="glyph">稿</div>
              <p>
                这本书还没有章节。
                <br />
                先立一根骨头，再往里填肉。
              </p>
              <button className="btn primary" onClick={() => createChapter(null, null)}>
                新建第一章
              </button>
            </div>
          </section>
        )}

        <RightDrawer
          chapter={selected}
          stats={{ ...stats, totalWords }}
          days={days}
          totalWords={totalWords}
          onPatch={onDrawerPatch}
          onRestore={restore}
          onToast={setToast}
        />
      </div>

      {toast ? <div className="toast">{toast}</div> : null}

      {settingsOpen ? (
        <Modal
          title="这本书的立项"
          desc="写给谁、解决什么问题。写不下去的时候，回来看这两栏。"
          onClose={() => setSettingsOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setSettingsOpen(false)}>
                取消
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  const res = await fetch(`/api/books/${book.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ...form,
                      deadline: form.deadline || null,
                      targetWords: Number(form.targetWords) || book.targetWords,
                    }),
                  });
                  const j = await res.json();
                  setSettingsOpen(false);
                  if (j.ok) {
                    router.refresh();
                    setToast("立项信息已更新");
                  } else {
                    setToast(j.message ?? "保存失败");
                  }
                }}
              >
                保存
              </button>
            </>
          }
        >
          <div className="field">
            <label>书名</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>副标题</label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              />
            </div>
            <div className="field">
              <label>目标字数</label>
              <input
                type="number"
                step={5000}
                value={form.targetWords}
                onChange={(e) => setForm({ ...form, targetWords: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="field">
            <label>写给谁看</label>
            <input
              type="text"
              value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value })}
              placeholder="越具体越好"
            />
          </div>
          <div className="field">
            <label>解决什么问题</label>
            <input
              type="text"
              value={form.promise}
              onChange={(e) => setForm({ ...form, promise: e.target.value })}
              placeholder="一句话说明这本书的价值"
            />
          </div>
          <div className="field">
            <label>截止日</label>
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            />
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
