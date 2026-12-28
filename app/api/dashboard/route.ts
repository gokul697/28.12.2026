import { requireSession } from "@/lib/auth";
import { handleRouteError, ok } from "@/lib/http";
import { getDashboard } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSession();
    return ok(await getDashboard());
  } catch (error) {
    return handleRouteError(error);
  }
}
