import { handle, ok, fail } from "@/lib/api";
import { createBook, listBooks } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(() => ok(listBooks()));
}

export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}));
    if (!body?.title || String(body.title).trim().length === 0) {
      return fail("TITLE_REQUIRED", 422, "书名不能为空");
    }
    const book = createBook({
      title: String(body.title).slice(0, 80),
      subtitle: body.subtitle,
      audience: body.audience,
      promise: body.promise,
      targetWords: Number(body.targetWords) || undefined,
      deadline: body.deadline || null,
      templateId: body.templateId,
    });
    return ok(book);
  });
}
