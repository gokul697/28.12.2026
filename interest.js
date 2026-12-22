function todayISO(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function monthKey(isoDate) {
  return isoDate.slice(0, 7);
}

function addMonths(yearMonth, delta) {
  const [year, month] = yearMonth.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  const nextYear = date.getFullYear();
  const nextMonth = String(date.getMonth() + 1).padStart(2, "0");
  return `${nextYear}-${nextMonth}`;
}

function lastDayOfMonth(yearMonth) {
  const [year, month] = yearMonth.split("-").map(Number);
  return new Date(year, month, 0).getDate();
}

function dueDateForMonth(yearMonth, dueDay) {
  const day = Math.min(dueDay, lastDayOfMonth(yearMonth));
  return `${yearMonth}-${String(day).padStart(2, "0")}`;
}

function monthsInclusive(startMonth, endMonth) {
  const months = [];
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

function parseRupeesToPaise(input) {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      return null;
    }
    input = String(input);
  }
  if (typeof input !== "string") {
    return null;
  }
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [rupees, fraction = ""] = trimmed.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) {
    return null;
  }
  return paise;
}

function formatRupees(paise) {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${rupees}.${fraction}`;
}

function parsePercentToBps(input) {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      return null;
    }
    input = String(input);
  }
  if (typeof input !== "string") {
    return null;
  }
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(bps)) {
    return null;
  }
  return bps;
}

function formatPercent(bps) {
  const whole = Math.floor(bps / 100);
  const fraction = String(bps % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

// Half-up to the nearest paise: remaining principal × monthly rate.
function calculateInterestPaise(remainingPaise, monthlyRateBps) {
  if (remainingPaise <= 0 || monthlyRateBps <= 0) {
    return 0;
  }
  const numerator = remainingPaise * monthlyRateBps;
  const quotient = Math.trunc(numerator / 10000);
  const remainder = numerator % 10000;
  return remainder >= 5000 ? quotient + 1 : quotient;
}

function remainingPrincipalFromPayments(principalPaise, payments) {
  let remaining = principalPaise;
  for (const payment of payments) {
    if (payment.type === "principal") {
      remaining -= payment.amount_paise;
    }
  }
  return remaining;
}

function remainingPrincipalAtMonthStart(principalPaise, payments, yearMonth) {
  const monthStart = `${yearMonth}-01`;
  let remaining = principalPaise;
  for (const payment of payments) {
    if (payment.type === "principal" && payment.date < monthStart) {
      remaining -= payment.amount_paise;
    }
  }
  return Math.max(0, remaining);
}

function sortPayments(payments) {
  return [...payments].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) {
      return byDate;
    }
    return (a.id || 0) - (b.id || 0);
  });
}

function monthStatus(unpaidPaise, dueDate, today) {
  if (unpaidPaise === 0) {
    return "Paid";
  }
  if (today > dueDate) {
    return "Overdue";
  }
  return "Due";
}

function overallStatus(months) {
  if (months.some((month) => month.status === "Overdue")) {
    return "Overdue";
  }
  if (months.some((month) => month.status === "Due")) {
    return "Due";
  }
  return "Paid";
}

function buildLoanLedger(loan, payments, today = todayISO()) {
  const sorted = sortPayments(payments);
  const startMonth = monthKey(loan.start_date);
  const currentMonth = monthKey(today);
  const months = [];

  for (const month of monthsInclusive(startMonth, currentMonth)) {
    const remainingPaise = remainingPrincipalAtMonthStart(
      loan.principal_paise,
      sorted,
      month
    );
    if (remainingPaise <= 0 && month !== startMonth) {
      continue;
    }
    const interestDuePaise = calculateInterestPaise(
      remainingPaise,
      loan.monthly_rate_bps
    );
    const dueDate = dueDateForMonth(month, loan.due_day);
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
    .reduce((sum, payment) => sum + payment.amount_paise, 0);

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
    loan.principal_paise,
    sorted
  );
  const unpaidInterestPaise = months.reduce(
    (sum, row) => sum + row.unpaidPaise,
    0
  );
  const overdueMonths = months.filter((row) => row.status === "Overdue");
  const overdueInterestPaise = overdueMonths.reduce(
    (sum, row) => sum + row.unpaidPaise,
    0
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

module.exports = {
  todayISO,
  isISODate,
  monthKey,
  addMonths,
  dueDateForMonth,
  parseRupeesToPaise,
  formatRupees,
  parsePercentToBps,
  formatPercent,
  calculateInterestPaise,
  remainingPrincipalFromPayments,
  buildLoanLedger,
  overallStatus,
};
