import { db, newId, now } from "./db";
import { keyAfter } from "./orderkey";
import { emptyDoc, isDoc, measure, type PMNode } from "./prose";
import { templateById } from "./templates";

import type { Book, Chapter, ChapterStatus } from "./types";

export type { Book, Chapter };

const mapBook = (r: any): Book => ({
  id: r.id,
  title: r.title,
  subtitle: r.subtitle,
  audience: r.audience,
  promise: r.promise,
  targetWords: r.target_words,
  deadline: r.deadline,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  totalWords: r.total_words ?? 0,
  chapterCount: r.chapter_count ?? 0,
  doneCount: r.done_count ?? 0,
  lastTouch: r.last_touch ?? null,
});

const mapChapter = (r: any): Chapter => ({
  id: r.id,
  bookId: r.book_id,
  parentId: r.parent_id,
  orderKey: r.order_key,
  title: r.title,
  summary: r.summary,
  intent: r.intent,
  depth: r.depth,
  status: r.status,
  targetWords: r.target_words,
  wordCount: r.word_count,
});

// ───────────────────────── 书架 ─────────────────────────

export function listBooks(): Book[] {
  return db()
    .all(
      `SELECT b.*,
        COALESCE((SELECT SUM(word_count) FROM chapters WHERE book_id = b.id), 0) AS total_words,
        (SELECT COUNT(*) FROM chapters WHERE book_id = b.id) AS chapter_count,
        (SELECT COUNT(*) FROM chapters WHERE book_id = b.id AND status = 'DONE') AS done_count,
        (SELECT MAX(updated_at) FROM chapters WHERE book_id = b.id) AS last_touch
       FROM books b
       ORDER BY COALESCE(last_touch, b.updated_at) DESC`,
    )
    .map(mapBook);
}

export function getBook(bookId: string): Book | null {
  const row = db().get(
    `SELECT b.*,
      COALESCE((SELECT SUM(word_count) FROM chapters WHERE book_id = b.id), 0) AS total_words,
      (SELECT COUNT(*) FROM chapters WHERE book_id = b.id) AS chapter_count,
      (SELECT COUNT(*) FROM chapters WHERE book_id = b.id AND status = 'DONE') AS done_count,
      (SELECT MAX(updated_at) FROM chapters WHERE book_id = b.id) AS last_touch
     FROM books b WHERE b.id = ?`,
    bookId,
  );
  return row ? mapBook(row) : null;
}

export function chaptersOf(bookId: string): Chapter[] {
  return db()
    .all(
      `SELECT * FROM chapters WHERE book_id = ?
       ORDER BY depth, parent_id, order_key`,
      bookId,
    )
    .map(mapChapter);
}

export type CreateBookInput = {
  title: string;
  subtitle?: string;
  audience?: string;
  promise?: string;
  targetWords?: number;
  deadline?: string | null;
  templateId?: string;
};

export function createBook(input: CreateBookInput): Book {
  const d = db();
  const bookId = newId("bk");
  const ts = now();
  const template = templateById(input.templateId);

  d.tx(() => {
    d.run(
      `INSERT INTO books (id, title, subtitle, audience, promise, target_words, deadline, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      bookId,
      input.title.trim(),
      input.subtitle?.trim() || null,
      input.audience?.trim() || null,
      input.promise?.trim() || null,
      input.targetWords && input.targetWords > 0 ? input.targetWords : 80000,
      input.deadline || null,
      ts,
      ts,
    );

    const created: Array<{ id: string; orderKey: string }> = [];
    for (const tpl of template.chapters) {
      const key = keyAfter(created, null);
      const chId = newId("ch");
      d.run(
        `INSERT INTO chapters (id, book_id, parent_id, order_key, title, intent, depth, status, word_count, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        chId,
        bookId,
        null,
        key,
        tpl.title,
        tpl.intent,
        0,
        "DRAFT",
        0,
        ts,
        ts,
      );
      created.push({ id: chId, orderKey: key });
      d.run(
        `INSERT INTO documents (id, chapter_id, content, plain_text, revision, word_count, char_count, updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        newId("doc"),
        chId,
        JSON.stringify(emptyDoc()),
        "",
        1,
        0,
        0,
        ts,
      );
    }

    // 预留：立项页写入的「写给谁」同时登记为首条术语，P2 术语校验直接可用
    d.run(
      `INSERT OR IGNORE INTO glossary_terms (id, book_id, canonical, aliases, category, locked)
       VALUES (?,?,?,?,?,1)`,
      newId("tm"),
      bookId,
      input.title.trim(),
      "[]",
      "term",
    );
  });

  return getBook(bookId)!;
}

export function updateBook(bookId: string, patch: Partial<CreateBookInput>) {
  const d = db();
  const fields: string[] = [];
  const values: any[] = [];
  const map: Record<string, string> = {
    title: "title",
    subtitle: "subtitle",
    audience: "audience",
    promise: "promise",
    targetWords: "target_words",
    deadline: "deadline",
  };
  for (const [k, col] of Object.entries(map)) {
    if ((patch as any)[k] !== undefined) {
      fields.push(`${col} = ?`);
      values.push((patch as any)[k] === "" ? null : (patch as any)[k]);
    }
  }
  if (!fields.length) return getBook(bookId);
  fields.push("updated_at = ?");
  values.push(now(), bookId);
  d.run(`UPDATE books SET ${fields.join(", ")} WHERE id = ?`, ...values);
  return getBook(bookId);
}

export function deleteBook(bookId: string) {
  db().run(`DELETE FROM books WHERE id = ?`, bookId);
}

// ───────────────────────── 章节 ─────────────────────────

export function getChapter(chapterId: string): Chapter | null {
  const row = db().get(`SELECT * FROM chapters WHERE id = ?`, chapterId);
  return row ? mapChapter(row) : null;
}

export function siblingsOf(bookId: string, parentId: string | null): Chapter[] {
  const rows = parentId
    ? db().all(
        `SELECT * FROM chapters WHERE book_id = ? AND parent_id = ? ORDER BY order_key`,
        bookId,
        parentId,
      )
    : db().all(
        `SELECT * FROM chapters WHERE book_id = ? AND parent_id IS NULL ORDER BY order_key`,
        bookId,
      );
  return rows.map(mapChapter);
}

export function createChapter(input: {
  bookId: string;
  parentId?: string | null;
  afterId?: string | null;
  title?: string;
}): Chapter {
  const d = db();
  const parentId = input.parentId || null;
  const parent = parentId ? getChapter(parentId) : null;
  if (parentId && !parent) throw new ApiError("NOT_FOUND", 404, "父章节不存在");
  const depth = parent ? parent.depth + 1 : 0;
  if (depth > 2) throw new ApiError("DEPTH_LIMIT", 422, "最多支持卷 / 章 / 节三层");

  const siblings = siblingsOf(input.bookId, parentId);
  const orderKey = keyAfter(siblings, input.afterId);
  const id = newId("ch");
  const ts = now();

  d.tx(() => {
    d.run(
      `INSERT INTO chapters (id, book_id, parent_id, order_key, title, depth, status, word_count, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      id,
      input.bookId,
      parentId,
      orderKey,
      input.title?.trim() || (depth === 0 ? "未命名章节" : "未命名小节"),
      depth,
      "DRAFT",
      0,
      ts,
      ts,
    );
    d.run(
      `INSERT INTO documents (id, chapter_id, content, plain_text, revision, word_count, char_count, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      newId("doc"),
      id,
      JSON.stringify(emptyDoc()),
      "",
      1,
      0,
      0,
      ts,
    );
  });

  return getChapter(id)!;
}

export function updateChapter(
  chapterId: string,
  patch: { title?: string; summary?: string | null; intent?: string | null; status?: string; targetWords?: number | null },
) {
  const d = db();
  const fields: string[] = [];
  const values: any[] = [];
  if (patch.title !== undefined) {
    fields.push("title = ?");
    values.push(patch.title.trim() || "未命名章节");
  }
  if (patch.summary !== undefined) {
    fields.push("summary = ?");
    values.push(patch.summary || null);
  }
  if (patch.intent !== undefined) {
    fields.push("intent = ?");
    values.push(patch.intent || null);
  }
  if (patch.status !== undefined) {
    if (!["DRAFT", "TODO", "DONE"].includes(patch.status)) {
      throw new ApiError("INVALID_STATUS", 422, "未知的章节状态");
    }
    fields.push("status = ?");
    values.push(patch.status);
  }
  if (patch.targetWords !== undefined) {
    fields.push("target_words = ?");
    values.push(patch.targetWords ?? null);
  }
  if (!fields.length) return getChapter(chapterId);
  fields.push("updated_at = ?");
  values.push(now(), chapterId);
  d.run(`UPDATE chapters SET ${fields.join(", ")} WHERE id = ?`, ...values);
  return getChapter(chapterId);
}

function descendantIds(chapterId: string): string[] {
  return db()
    .all<{ id: string }>(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM chapters WHERE id = ?
         UNION ALL
         SELECT c.id FROM chapters c JOIN sub s ON c.parent_id = s.id
       ) SELECT id FROM sub`,
      chapterId,
    )
    .map((r) => r.id);
}

export function moveChapter(chapterId: string, input: { parentId?: string | null; afterId?: string | null }) {
  const d = db();
  const node = getChapter(chapterId);
  if (!node) throw new ApiError("NOT_FOUND", 404, "章节不存在");

  const parentId = input.parentId || null;
  if (parentId) {
    if (descendantIds(chapterId).includes(parentId)) {
      throw new ApiError("CYCLE_MOVE", 422, "不能把章节拖进它自己或它的子章节");
    }
    const parent = getChapter(parentId);
    if (!parent) throw new ApiError("NOT_FOUND", 404, "目标父章节不存在");
    if (parent.bookId !== node.bookId) throw new ApiError("CROSS_BOOK", 422, "不能跨书移动");
    if (parent.depth + 1 > 2) throw new ApiError("DEPTH_LIMIT", 422, "最多支持三层结构");

    // 移入新父级时，整体下移子树深度
    const delta = parent.depth + 1 - node.depth;
    if (delta !== 0) {
      const ids = descendantIds(chapterId);
      for (const id of ids) {
        d.run(`UPDATE chapters SET depth = depth + ? WHERE id = ?`, delta, id);
      }
    }
  } else if (node.depth !== 0) {
    const ids = descendantIds(chapterId);
    for (const id of ids) {
      d.run(`UPDATE chapters SET depth = depth - ? WHERE id = ?`, node.depth, id);
    }
  }

  const siblings = siblingsOf(node.bookId, parentId).filter((s) => s.id !== chapterId);
  const orderKey = keyAfter(siblings, input.afterId ?? null);

  d.run(
    `UPDATE chapters SET parent_id = ?, order_key = ?, updated_at = ? WHERE id = ?`,
    parentId,
    orderKey,
    now(),
    chapterId,
  );
  return getChapter(chapterId);
}

export function deleteChapter(chapterId: string) {
  const node = getChapter(chapterId);
  if (!node) throw new ApiError("NOT_FOUND", 404, "章节不存在");
  db().run(`DELETE FROM chapters WHERE id = ?`, chapterId);
  db().run(`UPDATE books SET updated_at = ? WHERE id = ?`, now(), node.bookId);
}

// ───────────────────────── 文档 ─────────────────────────

export type DocPayload = {
  chapterId: string;
  content: PMNode;
  revision: number;
  wordCount: number;
  charCount: number;
  updatedAt: string;
};

export function getDoc(chapterId: string): DocPayload {
  const d = db();
  let row = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
  // 自愈：章节存在但文档缺失时补一份空文档，避免一次竞态把用户挡在门外
  if (!row) {
    const chapter = getChapter(chapterId);
    if (!chapter) throw new ApiError("NOT_FOUND", 404, "章节不存在");
    d.run(
      `INSERT INTO documents (id, chapter_id, content, plain_text, revision, word_count, char_count, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      newId("doc"),
      chapterId,
      JSON.stringify(emptyDoc()),
      "",
      1,
      0,
      0,
      now(),
    );
    row = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
  }
  return {
    chapterId,
    content: JSON.parse(row.content),
    revision: row.revision,
    wordCount: row.word_count,
    charCount: row.char_count,
    updatedAt: row.updated_at,
  };
}

export type SaveResult =
  | { ok: true; revision: number; wordCount: number; charCount: number; delta: number }
  | { ok: false; code: "REVISION_CONFLICT"; server: { content: PMNode; revision: number } };

const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;
const SNAPSHOT_WORD_DELTA = 1000;
const SNAPSHOT_KEEP = 50;

function maybeSnapshot(d: ReturnType<typeof db>, chapterId: string, doc: any) {
  const last = d.get<any>(
    `SELECT * FROM snapshots WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 1`,
    chapterId,
  );
  const byTime = !last || Date.now() - new Date(last.created_at).getTime() > SNAPSHOT_INTERVAL_MS;
  const byWords = last && Math.abs(doc.word_count - last.word_count) >= SNAPSHOT_WORD_DELTA;
  if (!byTime && !byWords) return;

  d.run(
    `INSERT INTO snapshots (id, chapter_id, revision, content, plain_text, word_count, kind, label, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    newId("sn"),
    chapterId,
    doc.revision,
    doc.content,
    doc.plain_text,
    doc.word_count,
    "AUTO",
    null,
    now(),
  );

  const stale = d.all<any>(
    `SELECT id FROM snapshots WHERE chapter_id = ? AND kind = 'AUTO'
     ORDER BY created_at DESC LIMIT -1 OFFSET ?`,
    chapterId,
    SNAPSHOT_KEEP,
  );
  for (const s of stale) d.run(`DELETE FROM snapshots WHERE id = ?`, s.id);
}

export function saveDoc(
  chapterId: string,
  input: { content: unknown; baseRevision: number },
): SaveResult {
  const d = db();
  if (!isDoc(input.content)) throw new ApiError("INVALID_DOC", 422, "文档结构不合法");

  const doc = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
  if (!doc) throw new ApiError("NOT_FOUND", 404, "文档不存在");

  if (doc.revision !== input.baseRevision) {
    return {
      ok: false,
      code: "REVISION_CONFLICT",
      server: { content: JSON.parse(doc.content), revision: doc.revision },
    };
  }

  const { text, words, chars } = measure(input.content);
  const ts = now();

  d.tx(() => {
    d.run(
      `UPDATE documents SET content = ?, plain_text = ?, revision = revision + 1,
        word_count = ?, char_count = ?, updated_at = ? WHERE chapter_id = ?`,
      JSON.stringify(input.content),
      text,
      words,
      chars,
      ts,
      chapterId,
    );
    d.run(`UPDATE chapters SET word_count = ?, updated_at = ? WHERE id = ?`, words, ts, chapterId);

    const delta = words - doc.word_count;
    const chapter = getChapter(chapterId)!;
    if (delta !== 0) {
      const day = new Date().toISOString().slice(0, 10);
      d.run(
        `INSERT INTO daily_stats (id, book_id, day, words_written, minutes)
         VALUES (?,?,?,?,0)
         ON CONFLICT(book_id, day) DO UPDATE SET words_written = words_written + ?`,
        newId("st"),
        chapter.bookId,
        day,
        Math.max(delta, 0),
        Math.max(delta, 0),
      );
      d.run(`UPDATE books SET updated_at = ? WHERE id = ?`, ts, chapter.bookId);
    }

    const fresh = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
    maybeSnapshot(d, chapterId, fresh);
  });

  return { ok: true, revision: input.baseRevision + 1, wordCount: words, charCount: chars, delta: words - doc.word_count };
}

export function listSnapshots(chapterId: string) {
  return db()
    .all<any>(
      `SELECT id, revision, word_count, kind, label, created_at
       FROM snapshots WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 60`,
      chapterId,
    )
    .map((r) => ({
      id: r.id,
      revision: r.revision,
      wordCount: r.word_count,
      kind: r.kind,
      label: r.label,
      createdAt: r.created_at,
    }));
}

export function createMilestone(chapterId: string, label: string) {
  const d = db();
  const doc = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
  if (!doc) throw new ApiError("NOT_FOUND", 404, "文档不存在");
  const id = newId("sn");
  d.run(
    `INSERT INTO snapshots (id, chapter_id, revision, content, plain_text, word_count, kind, label, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    id,
    chapterId,
    doc.revision,
    doc.content,
    doc.plain_text,
    doc.word_count,
    "MILESTONE",
    label || "手动版本",
    now(),
  );
  return listSnapshots(chapterId);
}

export function restoreSnapshot(chapterId: string, snapshotId: string) {
  const d = db();
  const snap = d.get<any>(`SELECT * FROM snapshots WHERE id = ? AND chapter_id = ?`, snapshotId, chapterId);
  if (!snap) throw new ApiError("NOT_FOUND", 404, "快照不存在");
  const current = d.get<any>(`SELECT * FROM documents WHERE chapter_id = ?`, chapterId);
  if (!current) throw new ApiError("NOT_FOUND", 404, "文档不存在");

  d.tx(() => {
    // 恢复前先保住当前状态，保证「恢复」这个动作本身也可以回滚
    d.run(
      `INSERT INTO snapshots (id, chapter_id, revision, content, plain_text, word_count, kind, label, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      newId("sn"),
      chapterId,
      current.revision,
      current.content,
      current.plain_text,
      current.word_count,
      "PRE_RESTORE",
      "恢复前自动留存",
      now(),
    );
    const parsed = JSON.parse(snap.content);
    const { text, words, chars } = measure(parsed);
    d.run(
      `UPDATE documents SET content = ?, plain_text = ?, revision = revision + 1,
        word_count = ?, char_count = ?, updated_at = ? WHERE chapter_id = ?`,
      snap.content,
      text,
      words,
      chars,
      now(),
      chapterId,
    );
    d.run(`UPDATE chapters SET word_count = ? WHERE id = ?`, words, chapterId);
  });

  return getDoc(chapterId);
}

export function latestSnapshotOf(chapterId: string) {
  return db().get<any>(
    `SELECT * FROM snapshots WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 1`,
    chapterId,
  );
}

// ───────────────────────── 统计 ─────────────────────────

export function bookStats(bookId: string) {
  const day = new Date().toISOString().slice(0, 10);
  const today = db().get<{ w: number }>(
    `SELECT COALESCE(words_written, 0) AS w FROM daily_stats WHERE book_id = ? AND day = ?`,
    bookId,
    day,
  );
  const book = getBook(bookId);
  return {
    totalWords: book?.totalWords ?? 0,
    targetWords: book?.targetWords ?? 0,
    chapterCount: book?.chapterCount ?? 0,
    doneCount: book?.doneCount ?? 0,
    todayWords: today?.w ?? 0,
  };
}

export function writingDays(bookId: string): Array<{ day: string; words_written: number }> {
  return db()
    .all<{ day: string; words_written: number }>(
      `SELECT day, words_written FROM daily_stats WHERE book_id = ? ORDER BY day DESC LIMIT 30`,
      bookId,
    )
    .map((r) => ({ day: r.day, words_written: r.words_written }));
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public status = 400,
    message?: string,
  ) {
    super(message ?? code);
  }
}
