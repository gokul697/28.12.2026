import { requireSession } from "@/lib/auth";
import { handleRouteError, httpError, ok } from "@/lib/http";
import { getLoanBundle } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireSession();
    const { id } = await context.params;
    const loanId = Number(id);
    if (!Number.isInteger(loanId) || loanId <= 0) {
      throw httpError(400, "Loan number is not valid.");
    }
    return ok(await getLoanBundle(loanId));
  } catch (error) {
    return handleRouteError(error);
  }
}
