const assert = require("assert");
const {
  parseRupeesToPaise,
  parsePercentToBps,
  calculateInterestPaise,
  buildLoanLedger,
  dueDateForMonth,
} = require("./interest");

function loan(overrides = {}) {
  return {
    principal_paise: 1000000,
    monthly_rate_bps: 200,
    start_date: "2026-01-10",
    due_day: 15,
    ...overrides,
  };
}

assert.strictEqual(parseRupeesToPaise("10000"), 1000000);
assert.strictEqual(parseRupeesToPaise("10000.50"), 1000050);
assert.strictEqual(parseRupeesToPaise("10.999"), null);
assert.strictEqual(parsePercentToBps("2"), 200);
assert.strictEqual(parsePercentToBps("2.5"), 250);
assert.strictEqual(calculateInterestPaise(1000000, 200), 20000);
assert.strictEqual(calculateInterestPaise(33333, 200), 667);
assert.strictEqual(dueDateForMonth("2026-02", 31), "2026-02-28");

const unpaid = buildLoanLedger(loan(), [], "2026-01-16");
assert.strictEqual(unpaid.thisMonthInterestDuePaise, 20000);
assert.strictEqual(unpaid.thisMonthStatus, "Overdue");
assert.strictEqual(unpaid.unpaidInterestPaise, 20000);

const dueToday = buildLoanLedger(loan(), [], "2026-01-15");
assert.strictEqual(dueToday.thisMonthStatus, "Due");

const paid = buildLoanLedger(
  loan(),
  [{ id: 1, type: "interest", amount_paise: 20000, date: "2026-01-15" }],
  "2026-01-16"
);
assert.strictEqual(paid.thisMonthStatus, "Paid");
assert.strictEqual(paid.unpaidInterestPaise, 0);

const partial = buildLoanLedger(
  loan(),
  [{ id: 1, type: "interest", amount_paise: 5000, date: "2026-01-12" }],
  "2026-01-16"
);
assert.strictEqual(partial.months[0].unpaidPaise, 15000);
assert.strictEqual(partial.thisMonthStatus, "Overdue");

const afterPrincipal = buildLoanLedger(
  loan(),
  [{ id: 1, type: "principal", amount_paise: 400000, date: "2026-01-20" }],
  "2026-02-16"
);
assert.strictEqual(afterPrincipal.months[0].interestDuePaise, 20000);
assert.strictEqual(afterPrincipal.months[1].interestDuePaise, 12000);
assert.strictEqual(afterPrincipal.remainingPrincipalPaise, 600000);
assert.strictEqual(afterPrincipal.unpaidInterestPaise, 32000);

const fifo = buildLoanLedger(
  loan(),
  [{ id: 1, type: "interest", amount_paise: 20000, date: "2026-02-16" }],
  "2026-02-16"
);
assert.strictEqual(fifo.months[0].status, "Paid");
assert.strictEqual(fifo.months[1].status, "Overdue");

console.log("interest tests passed");
