import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const row = db().get<{ c: number }>("SELECT COUNT(*) AS c FROM books");
    return NextResponse.json({
      ok: true,
      data: { status: "up", books: row?.c ?? 0, time: new Date().toISOString() },
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, code: "DB_UNAVAILABLE", message: e?.message }, { status: 503 });
  }
}
