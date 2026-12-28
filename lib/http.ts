import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export function handleRouteError(error: unknown) {
  if (error instanceof ZodError) {
    return fail(error.issues[0]?.message || "Please check the form.", 400);
  }
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 500;
  const message =
    error instanceof Error && status < 500
      ? error.message
      : "Something went wrong.";
  if (status >= 500) {
    console.error(error);
  }
  return fail(message, status);
}

export function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "unknown";
}
