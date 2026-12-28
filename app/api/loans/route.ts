import { requireSession } from "@/lib/auth";
import { handleRouteError, httpError, ok } from "@/lib/http";
import { parsePercentToBps, parseRupeesToPaise } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { getLoanBundle } from "@/lib/queries";
import { loanSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireSession();
    const body = loanSchema.parse(await request.json());
    const principalPaise = parseRupeesToPaise(body.principal);
    const monthlyRateBps = parsePercentToBps(body.monthlyRate);
    if (principalPaise == null || monthlyRateBps == null) {
      throw httpError(400, "Please check the principal and interest rate.");
    }

    const loanId = await prisma.$transaction(async (tx) => {
      let borrowerId = body.borrowerId ? BigInt(body.borrowerId) : null;
      if (borrowerId) {
        const existing = await tx.borrower.findUnique({
          where: { id: borrowerId },
        });
        if (!existing) {
          throw httpError(404, "Borrower not found.");
        }
      } else {
        const created = await tx.borrower.create({
          data: {
            name: body.name!.trim(),
            phone: body.phone!.trim(),
            notes: body.notes?.trim() || null,
          },
        });
        borrowerId = created.id;
      }

      const loan = await tx.loan.create({
        data: {
          borrowerId,
          principalPaise: BigInt(principalPaise),
          remainingPrincipalPaise: BigInt(principalPaise),
          monthlyRateBps,
          startDate: new Date(`${body.startDate}T00:00:00.000Z`),
          dueDay: body.dueDay,
          status: "active",
        },
      });

      await tx.auditEvent.create({
        data: {
          action: "create",
          entity: "loan",
          entityId: loan.id.toString(),
          detail: `Loan created for ${principalPaise} paise`,
        },
      });

      return Number(loan.id);
    });

    return ok(await getLoanBundle(loanId), 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
