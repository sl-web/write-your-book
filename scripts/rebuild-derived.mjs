#!/usr/bin/env node
/**
 * 重建派生字段：documents.plain_text / word_count / char_count，
 * 以及 chapters.word_count 的冗余汇总。
 *
 * 用途：派生字段任何时候都应该可以由 documents.content 重算出来。
 * 如果怀疑字数和正文不一致，跑这个脚本，不要手工改库。
 */
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

const file = process.env.DATABASE_FILE ?? path.join(process.cwd(), "data", "app.db");
if (!fs.existsSync(file)) {
  console.error(`找不到数据库：${file}（先跑一次 npm run dev 生成）`);
  process.exit(1);
}

// 口径与 src/lib/prose.ts 保持一致：汉字/假名 1 字，英文单词 1 字
const CJK = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF]/;
const LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

function countWords(text) {
  const latin = (text.match(LATIN_WORD) ?? []).length;
  let cjk = 0;
  for (const ch of text) if (CJK.test(ch)) cjk++;
  return latin + cjk;
}

function plainOf(node) {
  const walk = (n) => {
    if (n.type === "text") return n.text ?? "";
    if (n.type === "hardBreak") return "\n";
    const inner = (n.content ?? []).map(walk).join("");
    return ["paragraph", "heading", "listItem", "blockquote", "codeBlock", "doc"].includes(n.type)
      ? inner + "\n"
      : inner;
  };
  return walk(node).replace(/\n{3,}/g, "\n\n").trim();
}

const db = new DatabaseSync(file);
db.exec("PRAGMA foreign_keys = ON");

const rows = db.prepare("SELECT id, chapter_id, content FROM documents").all();
const updateDoc = db.prepare(
  "UPDATE documents SET plain_text = ?, word_count = ?, char_count = ? WHERE id = ?",
);
const updateChapter = db.prepare("UPDATE chapters SET word_count = ? WHERE id = ?");

let fixed = 0;
for (const row of rows) {
  let doc;
  try {
    doc = JSON.parse(row.content);
  } catch {
    console.warn(`跳过无法解析的文档：${row.chapter_id}`);
    continue;
  }
  const text = plainOf(doc);
  const words = countWords(text);
  const chars = Array.from(text).filter((c) => c.trim() !== "").length;
  updateDoc.run(text, words, chars, row.id);
  updateChapter.run(words, row.chapter_id);
  fixed += 1;
}

console.log(`已重建 ${fixed} 个文档的派生字段。`);
