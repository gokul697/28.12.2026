import { prisma } from "./prisma";
import {
  addMonths,
  buildLoanLedger,
  dateOnly,
  overallStatus,
  reminderMonthForLedger,
  todayISO,
  type PaymentRecord,
} from "./interest";
import { formatPercent, formatRupees, toNumber } from "./money";
import { httpError } from "./http";

function asPayments(
  payments: Array<{
    id: bigint;
    type: string;
    amountPaise: bigint;
    date: Date;
  }>,
): PaymentRecord[] {
  return payments.map((payment) => ({
    id: toNumber(payment.id),
    type: payment.type,
    amountPaise: toNumber(payment.amountPaise),
    date: dateOnly(payment.date),
  }));
}

function loanInput(loan: {
  principalPaise: bigint;
  monthlyRateBps: number;
  startDate: Date;
  dueDay: number;
}) {
  return {
    principalPaise: toNumber(loan.principalPaise),
    monthlyRateBps: loan.monthlyRateBps,
    startDate: dateOnly(loan.startDate),
    dueDay: loan.dueDay,
  };
}

export async function getBusinessName() {
  const row = await prisma.setting.findUnique({
    where: { key: "businessName" },
  });
  return row?.value || "Lending";
}

export async function getLoanBundle(id: number) {
  const loan = await prisma.loan.findUnique({
    where: { id: BigInt(id) },
    include: {
      borrower: true,
      payments: { orderBy: [{ date: "asc" }, { id: "asc" }] },
      reminders: true,
    },
  });
  if (!loan) {
    throw httpError(404, "Loan not found.");
  }
  const today = todayISO();
  const payments = asPayments(loan.payments);
  const ledger = buildLoanLedger(loanInput(loan), payments, today);
  const reminderMonth = reminderMonthForLedger(ledger);
  const reminder = reminderMonth
    ? loan.reminders.find((row) => row.month === reminderMonth)
    : null;

  return {
    today,
    borrower: {
      id: toNumber(loan.borrower.id),
      name: loan.borrower.name,
      phone: loan.borrower.phone,
      notes: loan.borrower.notes,
    },
    loan: {
      id: toNumber(loan.id),
      borrowerId: toNumber(loan.borrowerId),
      principalPaise: toNumber(loan.principalPaise),
      principal: formatRupees(toNumber(loan.principalPaise)),
      remainingPrincipalPaise: ledger.remainingPrincipalPaise,
      remainingPrincipal: ledger.remainingPrincipal,
      monthlyRateBps: loan.monthlyRateBps,
      monthlyRate: formatPercent(loan.monthlyRateBps),
      startDate: dateOnly(loan.startDate),
      dueDay: loan.dueDay,
      status: loan.status,
      unpaidInterestPaise: ledger.unpaidInterestPaise,
      unpaidInterest: ledger.unpaidInterest,
      overdueInterestPaise: ledger.overdueInterestPaise,
      overdueInterest: ledger.overdueInterest,
      thisMonthStatus: ledger.thisMonthStatus,
      thisMonthInterestDue: ledger.thisMonthInterestDue,
      reminderMonth,
      reminderSent: Boolean(reminder),
    },
    months: ledger.months,
    payments: loan.payments.map((payment) => ({
      id: toNumber(payment.id),
      type: payment.type,
      date: dateOnly(payment.date),
      notes: payment.notes,
      amountPaise: toNumber(payment.amountPaise),
      amount: formatRupees(toNumber(payment.amountPaise)),
    })),
  };
}

export async function listBorrowers() {
  const today = todayISO();
  const borrowers = await prisma.borrower.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: {
      loans: {
        include: { payments: true },
        orderBy: { id: "asc" },
      },
    },
  });

  return borrowers.map((borrower) => {
    let outstanding = 0;
    const statuses: string[] = [];
    const loans = borrower.loans.map((loan) => {
      const ledger = buildLoanLedger(
        loanInput(loan),
        asPayments(loan.payments),
        today,
      );
      outstanding += ledger.remainingPrincipalPaise;
      statuses.push(ledger.thisMonthStatus);
      return {
        id: toNumber(loan.id),
        remainingPrincipal: ledger.remainingPrincipal,
        thisMonthStatus: ledger.thisMonthStatus,
        status: loan.status,
      };
    });

    return {
      id: toNumber(borrower.id),
      name: borrower.name,
      phone: borrower.phone,
      notes: borrower.notes,
      outstandingPrincipal: formatRupees(outstanding),
      thisMonthStatus: loans.length ? overallStatus(statuses.map((status) => ({ status }))) : "Paid",
      loans,
    };
  });
}

export async function getDashboard() {
  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const loans = await prisma.loan.findMany({
    include: {
      borrower: true,
      payments: true,
      reminders: true,
    },
    orderBy: { id: "asc" },
  });

  let totalLentPaise = 0;
  let outstandingPrincipalPaise = 0;
  let interestExpectedThisMonthPaise = 0;
  const overdue = [];

  for (const loan of loans) {
    const ledger = buildLoanLedger(
      loanInput(loan),
      asPayments(loan.payments),
      today,
    );
    totalLentPaise += toNumber(loan.principalPaise);
    outstandingPrincipalPaise += ledger.remainingPrincipalPaise;
    if (loan.status === "active") {
      interestExpectedThisMonthPaise += ledger.thisMonthInterestDuePaise;
    }
    if (loan.status === "active" && ledger.overdueMonths.length) {
      const oldest = ledger.overdueMonths[0];
      const month = reminderMonthForLedger(ledger);
      const sent = month
        ? loan.reminders.find((row) => row.month === month)
        : null;
      overdue.push({
        loanId: toNumber(loan.id),
        name: loan.borrower.name,
        phone: loan.borrower.phone,
        dueDate: oldest.dueDate,
        overdueInterest: ledger.overdueInterest,
        reminderSent: Boolean(sent),
      });
    }
  }

  const payments = await prisma.payment.findMany({
    where: {
      date: {
        gte: new Date(`${currentMonth}-01T00:00:00.000Z`),
        lt: new Date(`${addMonths(currentMonth, 1)}-01T00:00:00.000Z`),
      },
    },
  });

  let interestPaid = 0;
  let principalPaid = 0;
  for (const payment of payments) {
    const date = dateOnly(payment.date);
    if (!date.startsWith(currentMonth)) {
      continue;
    }
    if (payment.type === "interest") {
      interestPaid += toNumber(payment.amountPaise);
    } else {
      principalPaid += toNumber(payment.amountPaise);
    }
  }

  return {
    today,
    totalLent: formatRupees(totalLentPaise),
    outstandingPrincipal: formatRupees(outstandingPrincipalPaise),
    interestExpectedThisMonth: formatRupees(interestExpectedThisMonthPaise),
    paidThisMonth: formatRupees(interestPaid + principalPaid),
    overdueCount: overdue.length,
    overdue,
  };
}
