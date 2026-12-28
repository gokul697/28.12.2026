import {
  createSessionValue,
  hashPin,
  pinIsSet,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { fail, handleRouteError, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { setupSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ pinSet: await pinIsSet() });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    if (await pinIsSet()) {
      return fail("A PIN is already saved. Please log in.", 400);
    }
    const body = setupSchema.parse(await request.json());
    const pinHash = hashPin(body.pin);
    await prisma.$transaction([
      prisma.setting.upsert({
        where: { key: "pinHash" },
        update: { value: pinHash },
        create: { key: "pinHash", value: pinHash },
      }),
      prisma.setting.upsert({
        where: { key: "businessName" },
        update: { value: body.businessName },
        create: { key: "businessName", value: body.businessName },
      }),
      prisma.auditEvent.create({
        data: {
          action: "setup",
          entity: "settings",
          entityId: "admin",
          detail: "Admin PIN created",
        },
      }),
    ]);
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
