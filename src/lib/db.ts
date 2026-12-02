import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * 数据层：Node 内置 SQLite（node:sqlite，零外部依赖）。
 *
 * 与《代码执行方案》第 4 章的差异（仅存储方言，不含结构语义）：
 * - PostgreSQL 的 Json 列 → SQLite TEXT，读写在 repository 层统一 JSON.parse/stringify
 * - PostgreSQL 的 String[]  → TEXT 存 JSON 数组（涉及 tags / aliases）
 * - Gin 索引               → 普通索引（单用户数据量下无差别）
 * 表、字段、外键、级联、派生字段语义与方案逐条对齐，方便日后迁 PG（只改 DDL 与类型）。
 */

const DDL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT,
  title        TEXT NOT NULL,
  subtitle     TEXT,
  audience     TEXT,
  promise      TEXT,
  target_words INTEGER NOT NULL DEFAULT 80000,
  deadline     TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id           TEXT PRIMARY KEY,
  book_id      TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  parent_id    TEXT REFERENCES chapters(id) ON DELETE CASCADE,
  order_key    TEXT NOT NULL,
  title        TEXT NOT NULL,
  summary      TEXT,
  intent       TEXT,
  depth        INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'DRAFT',
  target_words INTEGER,
  word_count   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, parent_id, order_key);
CREATE INDEX IF NOT EXISTS idx_chapters_status ON chapters(book_id, status);

CREATE TABLE IF NOT EXISTS documents (
  id         TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL UNIQUE REFERENCES chapters(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  plain_text TEXT NOT NULL DEFAULT '',
  revision   INTEGER NOT NULL DEFAULT 1,
  word_count INTEGER NOT NULL DEFAULT 0,
  char_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
  id         TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  revision   INTEGER NOT NULL,
  content    TEXT NOT NULL,
  plain_text TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  kind       TEXT NOT NULL DEFAULT 'AUTO',
  label      TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snapshots_chapter ON snapshots(chapter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS materials (
  id          TEXT PRIMARY KEY,
  book_id     TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'SNIPPET',
  title       TEXT NOT NULL,
  content     TEXT,
  source_url  TEXT,
  source_meta TEXT,
  tags        TEXT NOT NULL DEFAULT '[]',
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_materials_book ON materials(book_id, created_at);

CREATE TABLE IF NOT EXISTS material_links (
  id          TEXT PRIMARY KEY,
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  chapter_id  TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  block_id    TEXT,
  created_at  TEXT NOT NULL,
  UNIQUE(material_id, chapter_id, block_id)
);

CREATE TABLE IF NOT EXISTS glossary_terms (
  id         TEXT PRIMARY KEY,
  book_id    TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  canonical  TEXT NOT NULL,
  aliases    TEXT NOT NULL DEFAULT '[]',
  category   TEXT NOT NULL DEFAULT 'term',
  definition TEXT,
  locked     INTEGER NOT NULL DEFAULT 0,
  UNIQUE(book_id, canonical)
);

CREATE TABLE IF NOT EXISTS term_occurrences (
  id         TEXT PRIMARY KEY,
  term_id    TEXT NOT NULL REFERENCES glossary_terms(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  offset     INTEGER NOT NULL,
  text       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_stats (
  id            TEXT PRIMARY KEY,
  book_id       TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,
  words_written INTEGER NOT NULL DEFAULT 0,
  minutes       INTEGER NOT NULL DEFAULT 0,
  UNIQUE(book_id, day)
);
`;

type Row = Record<string, any>;

class Db {
  private handle: any;
  private stmtCache = new Map<string, any>();

  constructor(file: string) {
    const getBuiltin = (process as any).getBuiltinModule;
    if (typeof getBuiltin !== "function") {
      throw new Error("当前 Node 版本不支持 node:sqlite，需要 Node 22.5+");
    }
    const sqlite = getBuiltin.call(process, "node:sqlite");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.handle = new sqlite.DatabaseSync(file);
    this.handle.exec(DDL);
  }

  private stmt(sql: string) {
    let s = this.stmtCache.get(sql);
    if (!s) {
      s = this.handle.prepare(sql);
      this.stmtCache.set(sql, s);
    }
    return s;
  }

  all<T = Row>(sql: string, ...params: any[]): T[] {
    return this.stmt(sql).all(...params) as T[];
  }

  get<T = Row>(sql: string, ...params: any[]): T | undefined {
    return this.stmt(sql).get(...params) as T | undefined;
  }

  run(sql: string, ...params: any[]) {
    return this.stmt(sql).run(...params);
  }

  tx<T>(fn: () => T): T {
    this.handle.exec("BEGIN");
    try {
      const out = fn();
      this.handle.exec("COMMIT");
      return out;
    } catch (e) {
      this.handle.exec("ROLLBACK");
      throw e;
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __wb_db: Db | undefined;
}

export function db(): Db {
  if (!global.__wb_db) {
    const file = process.env.DATABASE_FILE
      ? path.resolve(process.env.DATABASE_FILE)
      : path.join(process.cwd(), "data", "app.db");
    global.__wb_db = new Db(file);
    ensureSeed(global.__wb_db);
  }
  return global.__wb_db;
}

export function newId(prefix = ""): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  return prefix ? `${prefix}_${id}` : id;
}

export const now = () => new Date().toISOString();

/**
 * 首次启动写入一本真实的示例书。不是 lorem ipsum —— 内容本身就是产品方法论，
 * 打开就能看到「一本写了一半的书」是什么样子。
 */
function ensureSeed(d: Db) {
  const count = d.get<{ c: number }>("SELECT COUNT(*) AS c FROM books");
  if (count && count.c > 0) return;

  const bookId = newId("bk");
  const ts = now();
  d.run(
    `INSERT INTO books (id, owner_id, title, subtitle, audience, promise, target_words, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    bookId,
    null,
    "把写书变成工程",
    "一个长篇非虚构作者的开工手册",
    "有方法论沉淀、有目录构想、但总写到第五章就停下的专业作者",
    "让一本书从「想起意」到「交出稿」变成可拆解、可度量、可回滚的过程",
    60000,
    ts,
    ts,
  );

  const chapters: Array<{
    title: string;
    intent: string;
    summary: string;
    status: string;
    paragraphs: string[];
    children?: Array<{ title: string; intent: string }>;
  }> = [
    {
      title: "第一章　为什么你总是写到第五章",
      intent: "让读者承认：问题不在自律，而在结构没有可回退的抓手。",
      summary: "从三个真实的中断场景出发，指出「结构塌陷」才是长篇写作的头号杀手。",
      status: "DONE",
      paragraphs: [
        "每个写不下去的人都以为是自己的问题。时间不够、意志力不够、才华不够。但如果把十个人的中断点画在一张图上，会发现它们挤在同一个位置：全书的三分之一处。",
        "三分之一是个残酷的刻度。此时你已经投入了足够多的沉没成本，舍不得推翻；又还没有写出足够多的成果，看不到终点。结构上任何一处错位，都会在这个位置集中爆发。",
        "真正的问题不是「写不动」，而是「改不动」。当八万字正文和大纲绑死在一起，调整一次章节顺序就等于重排全文，人的本能选择是硬着头皮往下写。于是论证线越走越偏，最后连自己都不相信这本书了。",
      ],
    },
    {
      title: "第二章　把大纲从正文里拆出来",
      intent: "给出全书的核心方法：结构与正文解耦。",
      summary: "大纲是独立可编辑的卡片层，正文挂在卡片下面；重排结构时正文跟随移动而不被改写。",
      status: "DRAFT",
      paragraphs: [
        "解法听起来简单到不像解法：把大纲从正文里拆出来。",
        "在传统文档里，大纲就是正文的标题行。你删掉一个标题，底下的三千字就失去了归属；你把第三章挪到第一章前面，得靠剪切粘贴，还要重新编号。结构信息寄生在内容里，任何一次结构调整都是对内容的手术。",
        "拆开之后，大纲是一层独立的卡片：每张卡片只有标题、一句话意图、目标字数和状态。正文是挂在卡片下的独立文档。移动卡片时，正文跟着走，一个字都不用改。",
        "这一步的意义不在「方便」，而在于它把「改结构」的成本从小时级降到了秒级。成本一降，人才会真的去改。",
      ],
    },
    {
      title: "第三章　让进度可见",
      intent: "说明为什么可见的进度比写作技巧更能救人。",
      summary: "今日/本章/全书三档进度，配合中断后回来的路径设计。",
      status: "DRAFT",
      paragraphs: [
        "写作最大的敌人不是写得慢，是「不知道还差多少」。",
        "打开文档时，你需要三秒内回答三个问题：昨天写到哪、今天该写哪一段、离目标还有多远。任何一个问题答不上来，这次打开就会以刷手机结束。",
      ],
      children: [
        { title: "3.1　三档进度", intent: "今日字数、本章完成度、全书完成度必须同时出现。" },
        { title: "3.2　中断后回来", intent: "用「上次停在这里」标记替代目录导航。" },
      ],
    },
    {
      title: "第四章　一致性是程序的主场",
      intent: "把一致性校验立为产品的招牌能力。",
      summary: "人名、术语、数字口径的三类冲突，人工通读查不全，程序可以。",
      status: "TODO",
      paragraphs: [],
    },
  ];

  let key = "a0";
  for (const ch of chapters) {
    const chId = newId("ch");
    d.run(
      `INSERT INTO chapters (id, book_id, parent_id, order_key, title, summary, intent, depth, status, word_count, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      chId,
      bookId,
      null,
      key,
      ch.title,
      ch.summary,
      ch.intent,
      0,
      ch.status,
      0,
      ts,
      ts,
    );
    key = bumpKey(key);

    const doc = paragraphsToDoc(ch.paragraphs);
    const text = ch.paragraphs.join("\n\n");
    const words = countWords(text);
    d.run(
      `INSERT INTO documents (id, chapter_id, content, plain_text, revision, word_count, char_count, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      newId("doc"),
      chId,
      JSON.stringify(doc),
      text,
      1,
      words,
      text.length,
      ts,
    );
    d.run(`UPDATE chapters SET word_count = ? WHERE id = ?`, words, chId);

    if (ch.children) {
      let ck = "a0";
      for (const sub of ch.children) {
        const subId = newId("ch");
        d.run(
          `INSERT INTO chapters (id, book_id, parent_id, order_key, title, summary, intent, depth, status, word_count, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          subId,
          bookId,
          chId,
          ck,
          sub.title,
          null,
          sub.intent,
          1,
          "DRAFT",
          0,
          ts,
          ts,
        );
        ck = bumpKey(ck);
        d.run(
          `INSERT INTO documents (id, chapter_id, content, plain_text, revision, word_count, char_count, updated_at)
           VALUES (?,?,?,?,?,?,?,?)`,
          newId("doc"),
          subId,
          JSON.stringify(paragraphsToDoc([])),
          "",
          1,
          0,
          0,
          ts,
        );
      }
    }
  }

  // 示例书写于过去两周：只在历史日期写入，今天从 0 开始，不伪造当天的活跃度
  const history = [620, 1180, 0, 940, 1560, 0, 0, 720, 1340, 2100, 880, 0, 1650];
  history.forEach((words, i) => {
    if (words === 0) return;
    const day = new Date();
    day.setDate(day.getDate() - (history.length - i));
    d.run(
      `INSERT INTO daily_stats (id, book_id, day, words_written, minutes) VALUES (?,?,?,?,?)`,
      newId("st"),
      bookId,
      day.toISOString().slice(0, 10),
      words,
      Math.round(words / 18),
    );
  });
}

function bumpKey(key: string): string {
  const head = key.slice(0, -1);
  const last = key.slice(-1);
  const code = last.charCodeAt(0);
  if (code >= 122) return head + String.fromCharCode(code) + "0";
  return head + String.fromCharCode(code + 1);
}

function paragraphsToDoc(paragraphs: string[]) {
  return {
    type: "doc",
    content:
      paragraphs.length === 0
        ? [{ type: "paragraph" }]
        : paragraphs.map((p) => ({
            type: "paragraph",
            content: p ? [{ type: "text", text: p }] : undefined,
          })),
  };
}

const CJK = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF]/;
const LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

export function countWords(text: string): number {
  const latin = (text.match(LATIN_WORD) ?? []).length;
  let cjk = 0;
  for (const ch of text) if (CJK.test(ch)) cjk++;
  return latin + cjk;
}
