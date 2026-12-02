import { handle, ok, fail } from "@/lib/api";
import { buildDocx } from "@/lib/export/to-docx";
import { chaptersOf, getBook, getDoc } from "@/lib/repo";
import { docToMarkdown, docToText } from "@/lib/prose";
import { buildTree, flattenTree } from "@/lib/tree";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ bookId: string }> };

function filename(name: string) {
  const safe = name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
  return `${safe}_${new Date().toISOString().slice(0, 10)}`;
}

export async function GET(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { bookId } = await ctx.params;
    const book = getBook(bookId);
    if (!book) return fail("NOT_FOUND", 404, "书不存在");

    const format = new URL(req.url).searchParams.get("format") ?? "docx";
    const tree = buildTree(chaptersOf(bookId));
    const ordered = flattenTree(tree).map((c) => {
      let content = { type: "doc", content: [] as any[] };
      try {
        content = getDoc(c.id).content as any;
      } catch {
        /* 空章节按空文档处理 */
      }
      return { title: c.title, depth: c.depth, content: content as any };
    });

    if (ordered.length === 0) return fail("EMPTY_BOOK", 422, "这本书还没有章节");

    if (format === "md") {
      const body = ordered
        .map((c) => {
          const level = "#".repeat(Math.min(c.depth + 2, 6));
          return `${level} ${c.title}\n\n${docToMarkdown(c.content)}`;
        })
        .join("\n\n");
      const md = `# ${book.title}\n\n${book.subtitle ? `> ${book.subtitle}\n\n` : ""}${body}\n`;
      return new Response(md, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename(book.title) + ".md")}`,
        },
      });
    }

    if (format === "txt") {
      const body = ordered
        .map((c) => `${c.title}\n\n${docToText(c.content)}`)
        .join("\n\n\n");
      return new Response(`${book.title}\n\n${body}\n`, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename(book.title) + ".txt")}`,
        },
      });
    }

    const buffer = await buildDocx({
      title: book.title,
      subtitle: book.subtitle,
      audience: book.audience,
      chapters: ordered,
    });

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename(book.title) + ".docx")}`,
        "X-Export-Hint": "docx-open-then-refresh-toc",
      },
    });
  });
}
