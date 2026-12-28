import {
  createSessionValue,
  recordLoginAttempt,
  SESSION_COOKIE,
  sessionCookieOptions,
  tooManyLogins,
  verifyPin,
} from "@/lib/auth";
import { clientIp, fail, handleRouteError, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { pinSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    if (await tooManyLogins(ip)) {
      return fail("Too many PIN tries. Wait 15 minutes and try again.", 429);
    }
    const body = pinSchema.parse(await request.json());
    const stored = await prisma.setting.findUnique({ where: { key: "pinHash" } });
    if (!stored?.value || !verifyPin(body.pin, stored.value)) {
      await recordLoginAttempt(ip);
      return fail("That PIN is not correct.", 401);
    }
    const response = ok({ ready: true });
    response.cookies.set(
      SESSION_COOKIE,
      createSessionValue(),
      sessionCookieOptions(),
    );
    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
