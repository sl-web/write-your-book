import { handle, ok, fail } from "@/lib/api";
import { deleteChapter, getChapter, updateChapter } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ chapterId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const chapter = getChapter(chapterId);
    if (!chapter) return fail("NOT_FOUND", 404, "章节不存在");
    return ok(chapter);
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const chapter = updateChapter(chapterId, body);
    if (!chapter) return fail("NOT_FOUND", 404, "章节不存在");
    return ok(chapter);
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    deleteChapter(chapterId);
    return ok({ deleted: chapterId });
  });
}
