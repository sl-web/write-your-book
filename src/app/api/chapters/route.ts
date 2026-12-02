import { handle, ok, fail } from "@/lib/api";
import { createChapter } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}));
    if (!body?.bookId) return fail("BOOK_REQUIRED", 422, "缺少 bookId");
    const chapter = createChapter({
      bookId: body.bookId,
      parentId: body.parentId ?? null,
      afterId: body.afterId ?? null,
      title: body.title,
    });
    return ok(chapter);
  });
}
