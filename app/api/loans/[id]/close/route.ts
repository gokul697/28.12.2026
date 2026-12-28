import { requireSession } from "@/lib/auth";
import { handleRouteError, httpError, ok } from "@/lib/http";
import { dateOnly } from "@/lib/interest";
import { toNumber } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { getLoanBundle } from "@/lib/queries";
import { remainingPrincipalFromPayments } from "@/lib/interest";

export const dynamic = "force-dynamic";

export async function POST(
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

    await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: BigInt(loanId) },
        include: { payments: true },
      });
      if (!loan) {
        throw httpError(404, "Loan not found.");
      }
      const remaining = remainingPrincipalFromPayments(
        toNumber(loan.principalPaise),
        loan.payments.map((payment) => ({
          type: payment.type,
          amountPaise: toNumber(payment.amountPaise),
          date: dateOnly(payment.date),
        })),
      );
      if (remaining > 0) {
        throw httpError(
          400,
          "This loan still has principal left. Record the remaining principal payment first.",
        );
      }
      if (loan.status !== "closed") {
        await tx.loan.update({
          where: { id: loan.id },
          data: { status: "closed", remainingPrincipalPaise: BigInt(0) },
        });
        await tx.auditEvent.create({
          data: {
            action: "close",
            entity: "loan",
            entityId: loan.id.toString(),
            detail: "Loan closed after principal was repaid",
          },
        });
      }
    });

    return ok(await getLoanBundle(loanId));
  } catch (error) {
    return handleRouteError(error);
  }
}
