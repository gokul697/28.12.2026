import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { handleRouteError, ok } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const response = ok({ ready: true });
    response.cookies.set(SESSION_COOKIE, "", {
      ...sessionCookieOptions(),
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
