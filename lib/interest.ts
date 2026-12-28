import { formatRupees } from "./money";

export type PaymentRecord = {
  id?: number;
  type: string;
  amountPaise: number;
  date: string;
};

export type LoanRecord = {
  principalPaise: number;
  monthlyRateBps: number;
  startDate: string;
  dueDay: number;
};

export type MonthRow = {
  month: string;
  dueDate: string;
  remainingPrincipalPaise: number;
  remainingPrincipal: string;
  interestDuePaise: number;
  interestDue: string;
  paidPaise: number;
  paid: string;
  unpaidPaise: number;
  unpaid: string;
  status: "Due" | "Overdue" | "Paid";
};

export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function addMonths(yearMonth: string, delta: number): string {
  const [year, month] = yearMonth.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  const nextYear = date.getUTCFullYear();
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${nextYear}-${nextMonth}`;
}

export function lastDayOfMonth(yearMonth: string): number {
  const [year, month] = yearMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function dueDateForMonth(yearMonth: string, dueDay: number): string {
  const day = Math.min(dueDay, lastDayOfMonth(yearMonth));
  return `${yearMonth}-${String(day).padStart(2, "0")}`;
}

export function monthsInclusive(startMonth: string, endMonth: string): string[] {
  const months: string[] = [];
  let current = startMonth;
  while (current <= endMonth) {
    months.push(current);
    current = addMonths(current, 1);
    if (months.length > 600) {
      break;
    }
  }
  return months;
}

export function calculateInterestPaise(
  remainingPaise: number,
  monthlyRateBps: number,
): number {
  if (remainingPaise <= 0 || monthlyRateBps <= 0) {
    return 0;
  }
  const numerator = remainingPaise * monthlyRateBps;
  const quotient = Math.trunc(numerator / 10000);
  const remainder = numerator % 10000;
  return remainder >= 5000 ? quotient + 1 : quotient;
}

export function remainingPrincipalFromPayments(
  principalPaise: number,
  payments: PaymentRecord[],
): number {
  let remaining = principalPaise;
  for (const payment of payments) {
    if (payment.type === "principal") {
      remaining -= payment.amountPaise;
    }
  }
  return remaining;
}

export function remainingPrincipalAtMonthStart(
  principalPaise: number,
  payments: PaymentRecord[],
  yearMonth: string,
): number {
  const monthStart = `${yearMonth}-01`;
  let remaining = principalPaise;
  for (const payment of payments) {
    if (payment.type === "principal" && payment.date < monthStart) {
      remaining -= payment.amountPaise;
    }
  }
  return Math.max(0, remaining);
}

function sortPayments(payments: PaymentRecord[]): PaymentRecord[] {
  return [...payments].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) {
      return byDate;
    }
    return (a.id || 0) - (b.id || 0);
  });
}

function monthStatus(
  unpaidPaise: number,
  dueDate: string,
  today: string,
): "Due" | "Overdue" | "Paid" {
  if (unpaidPaise === 0) {
    return "Paid";
  }
  if (today > dueDate) {
    return "Overdue";
  }
  return "Due";
}

export function overallStatus(
  months: Array<{ status: string }>,
): "Due" | "Overdue" | "Paid" {
  if (months.some((month) => month.status === "Overdue")) {
    return "Overdue";
  }
  if (months.some((month) => month.status === "Due")) {
    return "Due";
  }
  return "Paid";
}

export function buildLoanLedger(
  loan: LoanRecord,
  payments: PaymentRecord[],
  today = todayISO(),
) {
  const sorted = sortPayments(payments);
  const startMonth = monthKey(loan.startDate);
  const currentMonth = monthKey(today);
  const months: MonthRow[] = [];

  for (const month of monthsInclusive(startMonth, currentMonth)) {
    const remainingPaise = remainingPrincipalAtMonthStart(
      loan.principalPaise,
      sorted,
      month,
    );
    if (remainingPaise <= 0 && month !== startMonth) {
      continue;
    }
    const interestDuePaise = calculateInterestPaise(
      remainingPaise,
      loan.monthlyRateBps,
    );
    const dueDate = dueDateForMonth(month, loan.dueDay);
    months.push({
      month,
      dueDate,
      remainingPrincipalPaise: remainingPaise,
      remainingPrincipal: formatRupees(remainingPaise),
      interestDuePaise,
      interestDue: formatRupees(interestDuePaise),
      paidPaise: 0,
      paid: formatRupees(0),
      unpaidPaise: interestDuePaise,
      unpaid: formatRupees(interestDuePaise),
      status: "Due",
    });
  }

  let leftoverInterest = sorted
    .filter((payment) => payment.type === "interest")
    .reduce((sum, payment) => sum + payment.amountPaise, 0);

  for (const row of months) {
    const applied = Math.min(row.unpaidPaise, leftoverInterest);
    row.paidPaise = applied;
    row.paid = formatRupees(applied);
    row.unpaidPaise -= applied;
    row.unpaid = formatRupees(row.unpaidPaise);
    leftoverInterest -= applied;
    row.status = monthStatus(row.unpaidPaise, row.dueDate, today);
  }

  const remainingPrincipalPaise = remainingPrincipalFromPayments(
    loan.principalPaise,
    sorted,
  );
  const unpaidInterestPaise = months.reduce(
    (sum, row) => sum + row.unpaidPaise,
    0,
  );
  const overdueMonths = months.filter((row) => row.status === "Overdue");
  const overdueInterestPaise = overdueMonths.reduce(
    (sum, row) => sum + row.unpaidPaise,
    0,
  );
  const current = months.find((row) => row.month === currentMonth) || null;

  return {
    months,
    remainingPrincipalPaise,
    remainingPrincipal: formatRupees(remainingPrincipalPaise),
    unpaidInterestPaise,
    unpaidInterest: formatRupees(unpaidInterestPaise),
    overdueInterestPaise,
    overdueInterest: formatRupees(overdueInterestPaise),
    overdueMonths,
    currentMonth: current,
    thisMonthStatus: overallStatus(months),
    thisMonthInterestDuePaise: current ? current.interestDuePaise : 0,
    thisMonthInterestDue: formatRupees(current ? current.interestDuePaise : 0),
  };
}

export function reminderMonthForLedger(
  ledger: ReturnType<typeof buildLoanLedger>,
): string | null {
  if (!ledger.overdueMonths.length) {
    return null;
  }
  return ledger.overdueMonths[0].month;
}

export function toWhatsAppNumber(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function formatMessageDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function buildReminderMessage({
  name,
  amount,
  date,
  businessName,
}: {
  name: string;
  amount: string;
  date: string;
  businessName: string;
}): string {
  return `Hello ${name}, monthly interest of Rs ${amount} was due on ${formatMessageDate(date)}. Please pay. — ${businessName}`;
}

export function dateOnly(value: Date | string): string {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}
