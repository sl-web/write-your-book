import { handle, ok } from "@/lib/api";
import { createMilestone, listSnapshots } from "@/lib/repo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ chapterId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    return ok(listSnapshots(chapterId));
  });
}

export async function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { chapterId } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    return ok(createMilestone(chapterId, String(body?.label ?? "").slice(0, 40)));
  });
}
