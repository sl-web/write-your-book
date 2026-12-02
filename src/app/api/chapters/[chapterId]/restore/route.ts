import { handle, ok, fail } from "@/lib/api";
import { restoreSnapshot } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ chapterId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    if (!body?.snapshotId) return fail("SNAPSHOT_REQUIRED", 422, "缺少 snapshotId");
    return ok(restoreSnapshot(chapterId, body.snapshotId));
  });
}
