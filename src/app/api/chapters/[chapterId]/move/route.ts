import { handle, ok, fail } from "@/lib/api";
import { moveChapter } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ chapterId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const chapter = moveChapter(chapterId, {
      parentId: body.parentId ?? null,
      afterId: body.afterId ?? null,
    });
    if (!chapter) return fail("NOT_FOUND", 404, "章节不存在");
    return ok(chapter);
  });
}
