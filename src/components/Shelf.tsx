"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "./Modal";
import type { Book } from "@/lib/repo";
import { fmtNum, fmtWords, pct, relTime } from "@/lib/format";
import type { TemplateId } from "@/lib/templates";

type TemplateOption = { id: TemplateId; name: string; desc: string; count: number };

export function Shelf({ books, templates }: { books: Book[]; templates: TemplateOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    audience: "",
    promise: "",
    targetWords: 80000,
    deadline: "",
    templateId: "problem-solution" as TemplateId,
  });

  const totalWords = books.reduce((s, b) => s + b.totalWords, 0);
  const totalChapters = books.reduce((s, b) => s + b.chapterCount, 0);

  async function submit() {
    if (!form.title.trim()) {
      setErr("先给这本书起个名字");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message ?? "创建失败");
      router.push(`/books/${json.data.id}`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="shelf-shell">
      <header className="shelf-head">
        <div className="brand">
          <div className="brand-mark">稿</div>
          <div>
            <div className="brand-title">写书程序</div>
            <div className="brand-sub">以结构与素材为骨架的成书工作台</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ textAlign: "right", fontSize: 11.5, color: "var(--ink-3)", lineHeight: 1.7 }}>
            <div>
              书架累计 <b style={{ color: "var(--ink)", fontFamily: "var(--mono)", fontWeight: 500 }}>{fmtNum(totalWords)}</b> 字
            </div>
            <div>{totalChapters} 个章节</div>
          </div>
          <button className="btn primary" onClick={() => setOpen(true)}>
            新建一本书
          </button>
        </div>
      </header>

      <div className="shelf-body">
        <div className="shelf-meta">
          <h2>我的书架</h2>
          <span>{books.length > 0 ? `${books.length} 本在写` : "还没有书"}</span>
        </div>

        <div className="book-grid">
          {books.map((b) => {
            const percent = pct(b.totalWords, b.targetWords);
            return (
              <Link key={b.id} href={`/books/${b.id}`} className="book-card">
                <h3>{b.title}</h3>
                <div className="sub">{b.subtitle || b.promise || "还没有写清这本书要给谁看"}</div>
                <div className="spacer" />
                <div className="book-progress">
                  <div className="row">
                    <span>
                      {fmtWords(b.totalWords)} / {fmtWords(b.targetWords)}
                    </span>
                    <span className="pct">{percent}%</span>
                  </div>
                  <div className="bar">
                    <i style={{ width: `${percent}%` }} />
                  </div>
                </div>
                <div className="book-foot">
                  <span>{b.chapterCount} 章</span>
                  <span>定稿 {b.doneCount}</span>
                  <span style={{ marginLeft: "auto" }}>{relTime(b.lastTouch)}</span>
                </div>
              </Link>
            );
          })}

          <button className="new-card" onClick={() => setOpen(true)}>
            <span className="plus">＋</span>
            <span style={{ fontSize: 13 }}>新建一本书</span>
            <span style={{ fontSize: 11.5, opacity: 0.8 }}>选一个结构模板，5 分钟出现第一章</span>
          </button>
        </div>

        <div className="shelf-note">
          <span>先保「能写完」，再保「写得好」，最后保「给别人看」。</span>
          <span style={{ fontFamily: "var(--sans)", fontSize: 11.5, letterSpacing: 0.02 }}>
            本地优先 · 随时可全量导出 · 数据不锁定
          </span>
        </div>
      </div>

      {open ? (
        <Modal
          title="新建一本书"
          desc="先想清楚写给谁、解决什么。这两栏会在你写不动的时候把你拉回来。"
          onClose={() => !busy && setOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setOpen(false)} disabled={busy}>
                取消
              </button>
              <button className="btn primary" onClick={submit} disabled={busy}>
                {busy ? "正在建书…" : "开始写"}
              </button>
            </>
          }
        >
          <div className="field">
            <label>书名</label>
            <input
              type="text"
              autoFocus
              placeholder="例如：把写书变成工程"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>副标题（可选）</label>
              <input
                type="text"
                placeholder="一句话说明这本书"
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
              placeholder="例如：有方法论、有目录，但总写到第五章就停下的专业作者"
              value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value })}
            />
            <div className="hint">越具体越好。写不下去时，这一栏决定你删掉哪一段。</div>
          </div>
          <div className="field">
            <label>解决什么问题</label>
            <input
              type="text"
              placeholder="例如：让写书从一次冲刺，变成可拆解、可度量的工程"
              value={form.promise}
              onChange={(e) => setForm({ ...form, promise: e.target.value })}
            />
          </div>
          <div className="field">
            <label>结构模板</label>
            <div className="tpl-grid">
              {templates.map((t) => (
                <button
                  key={t.id}
                  className={`tpl ${form.templateId === t.id ? "on" : ""}`}
                  onClick={() => setForm({ ...form, templateId: t.id })}
                  type="button"
                >
                  <b>{t.name}</b>
                  <span>{t.desc}</span>
                </button>
              ))}
            </div>
            <div className="hint">模板只生成骨架，每章都带一句「本章要证明什么」，可随时改。</div>
          </div>
          <div className="field">
            <label>截止日（可选）</label>
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            />
          </div>
          {err ? <div style={{ color: "var(--danger)", fontSize: 12.5 }}>{err}</div> : null}
        </Modal>
      ) : null}
    </div>
  );
}
