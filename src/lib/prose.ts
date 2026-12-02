/**
 * ProseMirror JSON 的读取层。所有导出、统计、检索都从这里取数据，
 * 保证「一份 JSON 派生多种输出」不会各自为政。
 */

export type PMMark = { type: string; attrs?: Record<string, any> };
export type PMNode = {
  type: string;
  attrs?: Record<string, any>;
  content?: PMNode[];
  text?: string;
  marks?: PMMark[];
};

export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullet"; text: string; depth: number }
  | { kind: "ordered"; text: string; index: number; depth: number }
  | { kind: "quote"; text: string }
  | { kind: "code"; text: string }
  | { kind: "rule" };

export const CJK = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF]/;
const LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

/** 中文口径：一个汉字 / 一个假名算 1 字，一个英文单词算 1 字 */
export function countWords(text: string): number {
  const latin = (text.match(LATIN_WORD) ?? []).length;
  let cjk = 0;
  for (const ch of text) if (CJK.test(ch)) cjk++;
  return latin + cjk;
}

export function countChars(text: string): number {
  return Array.from(text).filter((c) => c.trim() !== "").length;
}

export function inlineText(node: PMNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (!node.content) return "";
  return node.content.map(inlineText).join("");
}

function inlineMarkdown(node: PMNode): string {
  if (node.type === "text") {
    let t = node.text ?? "";
    for (const m of node.marks ?? []) {
      if (m.type === "bold") t = `**${t}**`;
      else if (m.type === "italic") t = `*${t}*`;
      else if (m.type === "code") t = `\`${t}\``;
      else if (m.type === "strike") t = `~~${t}~~`;
      else if (m.type === "link") t = `[${t}](${m.attrs?.href ?? ""})`;
    }
    return t;
  }
  if (node.type === "hardBreak") return "  \n";
  return (node.content ?? []).map(inlineMarkdown).join("");
}

/** 展平为块序列，供 docx / md / txt 共用 */
export function blocksOf(doc: PMNode): Block[] {
  const out: Block[] = [];
  for (const node of doc.content ?? []) {
    switch (node.type) {
      case "heading":
        out.push({ kind: "heading", level: Number(node.attrs?.level ?? 1), text: inlineText(node) });
        break;
      case "paragraph": {
        const text = inlineText(node);
        if (text.trim()) out.push({ kind: "paragraph", text });
        break;
      }
      case "blockquote": {
        const text = (node.content ?? []).map(inlineText).join("\n");
        if (text.trim()) out.push({ kind: "quote", text });
        break;
      }
      case "codeBlock":
        out.push({ kind: "code", text: (node.content ?? []).map(inlineText).join("\n") });
        break;
      case "horizontalRule":
        out.push({ kind: "rule" });
        break;
      case "bulletList":
        walkList(node, 0, out, false);
        break;
      case "orderedList":
        walkList(node, 0, out, true);
        break;
      default:
        if (node.content) out.push(...blocksOf({ type: "doc", content: node.content }));
    }
  }
  return out;
}

function walkList(node: PMNode, depth: number, out: Block[], ordered: boolean) {
  (node.content ?? []).forEach((item, i) => {
    const text = (item.content ?? [])
      .filter((c) => c.type === "paragraph" || c.type === "heading")
      .map(inlineText)
      .join(" ");
    if (ordered) out.push({ kind: "ordered", text, index: i + 1, depth });
    else out.push({ kind: "bullet", text, depth });
    for (const child of item.content ?? []) {
      if (child.type === "bulletList") walkList(child, depth + 1, out, false);
      if (child.type === "orderedList") walkList(child, depth + 1, out, true);
    }
  });
}

export function docToText(doc: PMNode): string {
  return blocksOf(doc)
    .map((b) => {
      switch (b.kind) {
        case "heading":
          return `${"#".repeat(Math.min(b.level, 6))} ${b.text}`;
        case "bullet":
          return `${"  ".repeat(b.depth)}- ${b.text}`;
        case "ordered":
          return `${"  ".repeat(b.depth)}${b.index}. ${b.text}`;
        case "quote":
          return b.text
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n");
        case "code":
          return "```\n" + b.text + "\n```";
        case "rule":
          return "---";
        default:
          return b.text;
      }
    })
    .join("\n\n");
}

/** 纯文本（不含 Markdown 标记），用于字数和后续一致性扫描 */
export function docToPlain(doc: PMNode): string {
  const walk = (n: PMNode): string => {
    if (n.type === "text") return n.text ?? "";
    if (n.type === "hardBreak") return "\n";
    const inner = (n.content ?? []).map(walk).join("");
    const blockTypes = new Set([
      "paragraph",
      "heading",
      "listItem",
      "blockquote",
      "codeBlock",
      "doc",
    ]);
    return blockTypes.has(n.type) ? inner + "\n" : inner;
  };
  return walk(doc)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function docToMarkdown(doc: PMNode, title?: string): string {
  const parts: string[] = [];
  if (title) parts.push(`# ${title}\n`);
  const push = (node: PMNode) => {
    for (const child of node.content ?? []) {
      switch (child.type) {
        case "heading":
          parts.push(`${"#".repeat(Math.min(Number(child.attrs?.level ?? 1), 6))} ${inlineText(child)}\n`);
          break;
        case "paragraph":
          parts.push(`${inlineMarkdown(child)}\n`);
          break;
        case "blockquote":
          parts.push(
            (child.content ?? [])
              .map((c) => `> ${inlineMarkdown(c)}`)
              .join("\n") + "\n",
          );
          break;
        case "codeBlock":
          parts.push("```\n" + (child.content ?? []).map(inlineText).join("\n") + "\n```\n");
          break;
        case "horizontalRule":
          parts.push("---\n");
          break;
        case "bulletList":
        case "orderedList":
          (child.content ?? []).forEach((li, i) => {
            const marker = child.type === "orderedList" ? `${i + 1}.` : "-";
            const text = (li.content ?? []).map((p) => inlineText(p)).join(" ");
            parts.push(`${marker} ${text}\n`);
          });
          break;
      }
    }
  };
  push(doc);
  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function emptyDoc(): PMNode {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

export function isDoc(value: any): value is PMNode {
  return !!value && value.type === "doc" && (value.content === undefined || Array.isArray(value.content));
}

export function measure(doc: PMNode) {
  const text = docToPlain(doc);
  return { text, words: countWords(text), chars: countChars(text) };
}
