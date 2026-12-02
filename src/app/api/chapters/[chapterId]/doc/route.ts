import { handle, ok, fail } from "@/lib/api";
import { getDoc, saveDoc } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ chapterId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    return ok(getDoc(chapterId));
  });
}

export async function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body.baseRevision !== "number") {
      return fail("INVALID_PAYLOAD", 422, "缺少 baseRevision");
    }
    const result = saveDoc(chapterId, {
      content: body.content,
      baseRevision: body.baseRevision,
    });
    if (!result.ok) {
      return Response.json({ ok: false, code: result.code, server: result.server }, { status: 409 });
    }
    return ok(result);
  });
}
