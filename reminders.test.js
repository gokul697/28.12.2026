const assert = require("assert");
const {
  toWhatsAppNumber,
  buildReminderMessage,
  reminderMonthForLedger,
  formatMessageDate,
  findBrowserExecutable,
} = require("./reminders");
const fs = require("fs");
const { buildLoanLedger } = require("./interest");

assert.strictEqual(toWhatsAppNumber("98765 43210"), "919876543210");
assert.strictEqual(toWhatsAppNumber("09876543210"), "919876543210");
assert.strictEqual(toWhatsAppNumber("+91 9876543210"), "919876543210");

assert.strictEqual(formatMessageDate("2026-12-15"), "15 Dec 2026");

assert.strictEqual(
  buildReminderMessage({
    name: "Ramesh",
    amount: "200.00",
    date: "2026-12-15",
    businessName: "Lending",
  }),
  "Hello Ramesh, monthly interest of Rs 200.00 was due on 15 Dec 2026. Please pay. — Lending"
);

const overdue = buildLoanLedger(
  {
    principal_paise: 1000000,
    monthly_rate_bps: 200,
    start_date: "2026-01-10",
    due_day: 15,
  },
  [],
  "2026-01-16"
);
assert.strictEqual(reminderMonthForLedger(overdue), "2026-01");

const dueToday = buildLoanLedger(
  {
    principal_paise: 1000000,
    monthly_rate_bps: 200,
    start_date: "2026-01-10",
    due_day: 15,
  },
  [],
  "2026-01-15"
);
assert.strictEqual(reminderMonthForLedger(dueToday), null);

const browserPath = findBrowserExecutable();
assert.ok(browserPath, "Chrome or Edge should be available for WhatsApp");
assert.ok(fs.existsSync(browserPath));

console.log("reminder tests passed");
