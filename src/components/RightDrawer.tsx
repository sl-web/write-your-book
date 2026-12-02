"use client";

import { useEffect, useState } from "react";
import type { Chapter, ChapterStatus, DayStat, Snapshot, Stats } from "@/lib/types";
import { clockTime, fmtNum, pct } from "@/lib/format";

type Props = {
  chapter: Chapter | null;
  stats: Stats;
  days: DayStat[];
  totalWords: number;
  onPatch: (patch: Partial<Chapter>) => void;
  onRestore: (snapshotId: string) => void;
  onToast: (msg: string) => void;
};

const TABS = ["大纲", "统计", "版本"] as const;
type Tab = (typeof TABS)[number];

const STATUS_LABEL: Record<ChapterStatus, string> = {
  DRAFT: "草稿",
  TODO: "待改",
  DONE: "定稿",
};

export function RightDrawer({ chapter, stats, days, totalWords, onPatch, onRestore, onToast }: Props) {
  const [tab, setTab] = useState<Tab>("大纲");
  const [snaps, setSnaps] = useState<Snapshot[]>([]);
  const [loadingSnaps, setLoadingSnaps] = useState(false);

  useEffect(() => {
    if (tab !== "版本" || !chapter) return;
    let alive = true;
    setLoadingSnaps(true);
    fetch(`/api/chapters/${chapter.id}/snapshots`)
      .then((r) => r.json())
      .then((j) => alive && j.ok && setSnaps(j.data))
      .finally(() => alive && setLoadingSnaps(false));
    return () => {
      alive = false;
    };
  }, [tab, chapter?.id]);

  const dayMap = new Map(days.map((d) => [d.day, d.words_written]));
  const series = Array.from({ length: 14 }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const key = d.toISOString().slice(0, 10);
    return { key, v: dayMap.get(key) ?? 0 };
  });
  const maxDay = Math.max(1, ...series.map((s) => s.v));
  const percent = pct(totalWords, stats.targetWords);

  async function saveMilestone() {
    if (!chapter) return;
    const label = window.prompt("给这个版本起个名字（可留空）", "") ?? "";
    const res = await fetch(`/api/chapters/${chapter.id}/snapshots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    });
    const j = await res.json();
    if (j.ok) {
      setSnaps(j.data);
      onToast("已存为一个版本");
    }
  }

  return (
    <aside className="drawer">
      <div className="drawer-tabs">
        {TABS.map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <div className="drawer-body">
        {tab === "大纲" ? (
          !chapter ? (
            <div style={{ fontSize: 12.5, color: "var(--ink-3)", lineHeight: 1.8 }}>
              从左侧选一章，或新建一章。
            </div>
          ) : (
            <>
              <div className="panel-section">
                <span className="label">本章要证明什么</span>
                <textarea
                  value={chapter.intent ?? ""}
                  placeholder="一句话。写不出来，说明这一章可以删。"
                  onChange={(e) => onPatch({ intent: e.target.value })}
                />
              </div>
              <div className="panel-section">
                <span className="label">章节摘要</span>
                <textarea
                  value={chapter.summary ?? ""}
                  placeholder="读完这一章，读者应该记住什么？"
                  onChange={(e) => onPatch({ summary: e.target.value })}
                />
              </div>
              <div className="panel-section">
                <span className="label">状态</span>
                <div className="status-group">
                  {(["DRAFT", "TODO", "DONE"] as ChapterStatus[]).map((s) => (
                    <button
                      key={s}
                      className={chapter.status === s ? "on" : ""}
                      onClick={() => onPatch({ status: s })}
                    >
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="panel-section">
                <span className="label">本章目标字数</span>
                <input
                  type="number"
                  step={500}
                  value={chapter.targetWords ?? ""}
                  placeholder="不设也行"
                  onChange={(e) =>
                    onPatch({ targetWords: e.target.value ? Number(e.target.value) : null })
                  }
                  style={{
                    width: "100%",
                    border: "1px solid var(--line)",
                    borderRadius: 6,
                    background: "var(--surface)",
                    padding: "8px 10px",
                    fontSize: 12.5,
                    outline: "none",
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  color: "var(--ink-3)",
                  lineHeight: 1.75,
                  borderTop: "1px solid var(--line)",
                  paddingTop: 14,
                }}
              >
                拖左侧章节可重排结构。正文挂在章节下，重排不会改写正文——这是这本书「改得动」的前提。
              </div>
            </>
          )
        ) : null}

        {tab === "统计" ? (
          <>
            <div>
              <span className="label">全书进度</span>
              <div className="stat-big" style={{ marginTop: 6 }}>
                <b>{fmtNum(totalWords)}</b>
                <span>/ {fmtNum(stats.targetWords)} 字</span>
              </div>
              <div className="bar" style={{ marginTop: 10, height: 4 }}>
                <i style={{ width: `${percent}%` }} />
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-3)", marginTop: 7 }}>
                {percent}% · 还差 {fmtNum(Math.max(0, stats.targetWords - totalWords))} 字
              </div>
            </div>

            <div className="stat-grid">
              <div className="stat-cell">
                <div className="k">今日</div>
                <div className="v" style={{ color: "var(--accent)" }}>
                  +{fmtNum(stats.todayWords)}
                </div>
              </div>
              <div className="stat-cell">
                <div className="k">本章</div>
                <div className="v">{chapter ? fmtNum(chapter.wordCount) : 0}</div>
              </div>
              <div className="stat-cell">
                <div className="k">总章数</div>
                <div className="v">{stats.chapterCount}</div>
              </div>
              <div className="stat-cell">
                <div className="k">定稿</div>
                <div className="v">{stats.doneCount}</div>
              </div>
            </div>

            <div>
              <span className="label">最近 14 天</span>
              <div className="spark">
                {series.map((s) => (
                  <i
                    key={s.key}
                    className={s.v > 0 ? "hot" : ""}
                    style={{ height: `${Math.max(2, (s.v / maxDay) * 44)}px` }}
                    title={`${s.key} · ${s.v} 字`}
                  />
                ))}
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 6 }}>
                写作是低频长周期行为，看「每周写了几天」，别看日活。
              </div>
            </div>
          </>
        ) : null}

        {tab === "版本" ? (
          !chapter ? (
            <div style={{ fontSize: 12.5, color: "var(--ink-3)" }}>先选一章。</div>
          ) : (
            <>
              <button className="btn" onClick={saveMilestone}>
                把当前内容存为一个版本
              </button>
              <div style={{ fontSize: 11, color: "var(--ink-3)", lineHeight: 1.7 }}>
                系统每 5 分钟或每净增 1000 字自动存一次快照，保留最近 50 份；手动版本永久保留。
              </div>
              <div>
                {loadingSnaps ? (
                  <div style={{ fontSize: 12, color: "var(--ink-3)" }}>加载中…</div>
                ) : snaps.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.8 }}>
                    还没有快照。写下第一段后就会开始自动留档。
                  </div>
                ) : (
                  snaps.map((s) => (
                    <div className="snap" key={s.id}>
                      <div>
                        <div className="t">
                          {clockTime(s.createdAt)}
                          <span className={`tag ${s.kind === "MILESTONE" ? "m" : ""}`}>
                            {s.kind === "MILESTONE"
                              ? s.label || "版本"
                              : s.kind === "PRE_RESTORE"
                                ? "恢复前"
                                : "自动"}
                          </span>
                        </div>
                        <div className="s">
                          v{s.revision} · {s.wordCount} 字
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          if (window.confirm("用这个版本覆盖当前内容？覆盖前会自动留存当前状态。")) {
                            onRestore(s.id);
                          }
                        }}
                      >
                        恢复
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )
        ) : null}
      </div>
    </aside>
  );
}
