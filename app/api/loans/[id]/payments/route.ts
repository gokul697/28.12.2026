import { requireSession } from "@/lib/auth";
import { handleRouteError, httpError, ok } from "@/lib/http";
import {
  buildLoanLedger,
  dateOnly,
  isISODate,
  todayISO,
} from "@/lib/interest";
import { parseRupeesToPaise, toNumber } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { getLoanBundle } from "@/lib/queries";
import { paymentSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireSession();
    const { id } = await context.params;
    const loanId = Number(id);
    if (!Number.isInteger(loanId) || loanId <= 0) {
      throw httpError(400, "Loan number is not valid.");
    }

    const body = paymentSchema.parse(await request.json());
    const amountPaise = parseRupeesToPaise(body.amount);
    if (amountPaise == null || amountPaise <= 0) {
      throw httpError(400, "Payment amount must be a rupee amount greater than zero.");
    }
    if (!isISODate(body.date)) {
      throw httpError(400, "Payment date must be a real date.");
    }
    if (body.date > todayISO()) {
      throw httpError(400, "Payment date cannot be in the future.");
    }

    const existing = await prisma.payment.findUnique({
      where: { idempotencyKey: body.idempotencyKey },
    });
    if (existing) {
      return ok(await getLoanBundle(loanId));
    }

    await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: BigInt(loanId) },
        include: { payments: true },
      });
      if (!loan) {
        throw httpError(404, "Loan not found.");
      }
      if (loan.status === "closed") {
        throw httpError(400, "This loan is closed. Payments cannot be added.");
      }
      if (body.date < dateOnly(loan.startDate)) {
        throw httpError(400, "Payment date cannot be before the loan start date.");
      }

      const payments = loan.payments.map((payment) => ({
        id: toNumber(payment.id),
        type: payment.type,
        amountPaise: toNumber(payment.amountPaise),
        date: dateOnly(payment.date),
      }));
      const ledger = buildLoanLedger(
        {
          principalPaise: toNumber(loan.principalPaise),
          monthlyRateBps: loan.monthlyRateBps,
          startDate: dateOnly(loan.startDate),
          dueDay: loan.dueDay,
        },
        payments,
      );

      if (body.type === "principal") {
        if (loan.status === "closed" || ledger.remainingPrincipalPaise <= 0) {
          throw httpError(400, "This loan has no principal left to repay.");
        }
        if (amountPaise > ledger.remainingPrincipalPaise) {
          throw httpError(400, "Principal payment is more than the remaining principal.");
        }
      } else if (amountPaise > ledger.unpaidInterestPaise) {
        throw httpError(400, "Interest payment is more than the unpaid interest.");
      }

      await tx.payment.create({
        data: {
          loanId: loan.id,
          amountPaise: BigInt(amountPaise),
          type: body.type,
          date: new Date(`${body.date}T00:00:00.000Z`),
          notes: body.notes?.trim() || null,
          idempotencyKey: body.idempotencyKey,
        },
      });

      const nextRemaining =
        body.type === "principal"
          ? ledger.remainingPrincipalPaise - amountPaise
          : ledger.remainingPrincipalPaise;

      await tx.loan.update({
        where: { id: loan.id },
        data: { remainingPrincipalPaise: BigInt(nextRemaining) },
      });

      await tx.auditEvent.create({
        data: {
          action: "payment",
          entity: "loan",
          entityId: loan.id.toString(),
          detail: `${body.type} payment of ${amountPaise} paise`,
        },
      });
    });

    return ok(await getLoanBundle(loanId), 201);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      const { id } = await context.params;
      return ok(await getLoanBundle(Number(id)));
    }
    return handleRouteError(error);
  }
}
