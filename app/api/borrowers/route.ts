import { requireSession } from "@/lib/auth";
import { handleRouteError, ok } from "@/lib/http";
import { listBorrowers } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSession();
    return ok(await listBorrowers());
  } catch (error) {
    return handleRouteError(error);
  }
}
