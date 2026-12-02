import { handle, ok, fail } from "@/lib/api";
import { bookStats, chaptersOf, deleteBook, getBook, updateBook, writingDays } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ bookId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { bookId } = await ctx.params;
    const book = getBook(bookId);
    if (!book) return fail("NOT_FOUND", 404, "书不存在");
    return ok({ book, chapters: chaptersOf(bookId), stats: bookStats(bookId), days: writingDays(bookId) });
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { bookId } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const book = updateBook(bookId, body);
    if (!book) return fail("NOT_FOUND", 404, "书不存在");
    return ok(book);
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { bookId } = await ctx.params;
    deleteBook(bookId);
    return ok({ deleted: bookId });
  });
}
