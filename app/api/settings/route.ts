import { requireSession } from "@/lib/auth";
import { handleRouteError, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getBusinessName } from "@/lib/queries";
import { settingsSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSession();
    return ok({ businessName: await getBusinessName() });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: Request) {
  try {
    await requireSession();
    const body = settingsSchema.parse(await request.json());
    await prisma.setting.upsert({
      where: { key: "businessName" },
      update: { value: body.businessName },
      create: { key: "businessName", value: body.businessName },
    });
    await prisma.auditEvent.create({
      data: {
        action: "update",
        entity: "settings",
        entityId: "businessName",
        detail: "Business name updated",
      },
    });
    return ok({ businessName: body.businessName });
  } catch (error) {
    return handleRouteError(error);
  }
}
