import { NextResponse } from "next/server";
import { ApiError } from "./repo";

export function ok<T>(data: T) {
  return NextResponse.json({ ok: true, data });
}

export function fail(code: string, status = 400, message?: string) {
  return NextResponse.json({ ok: false, code, message: message ?? code }, { status });
}

export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e: any) {
    if (e instanceof ApiError) return fail(e.code, e.status, e.message);
    console.error("[api]", e);
    return fail("INTERNAL", 500, e?.message ?? "服务器内部错误");
  }
}
