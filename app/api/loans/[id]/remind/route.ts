import { requireSession } from "@/lib/auth";
import { handleRouteError, httpError, ok } from "@/lib/http";
import {
  buildReminderMessage,
  toWhatsAppNumber,
} from "@/lib/interest";
import { prisma } from "@/lib/prisma";
import { getBusinessName, getLoanBundle } from "@/lib/queries";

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

    const detail = await getLoanBundle(loanId);
    if (!detail.loan.reminderMonth) {
      throw httpError(400, "This loan has no overdue interest to remind.");
    }

    const oldest = detail.months.find(
      (month) => month.month === detail.loan.reminderMonth,
    );
    const businessName = await getBusinessName();
    const message = buildReminderMessage({
      name: detail.borrower.name,
      amount: detail.loan.overdueInterest,
      date: oldest?.dueDate || detail.today,
      businessName,
    });
    const phone = toWhatsAppNumber(detail.borrower.phone);
    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    await prisma.reminder.upsert({
      where: {
        loanId_month: {
          loanId: BigInt(loanId),
          month: detail.loan.reminderMonth,
        },
      },
      update: { sentAt: new Date() },
      create: {
        loanId: BigInt(loanId),
        month: detail.loan.reminderMonth,
      },
    });

    await prisma.auditEvent.create({
      data: {
        action: "remind",
        entity: "loan",
        entityId: String(loanId),
        detail: `Reminder prepared for ${detail.loan.reminderMonth}`,
      },
    });

    return ok({
      message,
      whatsappUrl,
      alreadySent: detail.loan.reminderSent,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
