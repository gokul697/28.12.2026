import { describe, expect, it } from "vitest";
import {
  buildLoanLedger,
  buildReminderMessage,
  calculateInterestPaise,
  dueDateForMonth,
  reminderMonthForLedger,
  toWhatsAppNumber,
} from "./interest";
import { parsePercentToBps, parseRupeesToPaise } from "./money";

const loan = {
  principalPaise: 1000000,
  monthlyRateBps: 200,
  startDate: "2026-01-10",
  dueDay: 15,
};

describe("money parsing", () => {
  it("stores rupees as integer paise", () => {
    expect(parseRupeesToPaise("10000")).toBe(1000000);
    expect(parseRupeesToPaise("10000.50")).toBe(1000050);
    expect(parseRupeesToPaise("10.999")).toBeNull();
  });

  it("stores percent as basis points", () => {
    expect(parsePercentToBps("2")).toBe(200);
    expect(parsePercentToBps("2.5")).toBe(250);
  });
});

describe("interest math", () => {
  it("rounds half-up to the nearest paisa", () => {
    expect(calculateInterestPaise(1000000, 200)).toBe(20000);
    expect(calculateInterestPaise(33333, 200)).toBe(667);
  });

  it("clamps the due day to the last day of the month", () => {
    expect(dueDateForMonth("2026-02", 31)).toBe("2026-02-28");
  });

  it("marks unpaid interest overdue after the due day", () => {
    const unpaid = buildLoanLedger(loan, [], "2026-01-16");
    expect(unpaid.thisMonthInterestDuePaise).toBe(20000);
    expect(unpaid.thisMonthStatus).toBe("Overdue");
    expect(unpaid.unpaidInterestPaise).toBe(20000);
  });

  it("treats the due day itself as Due", () => {
    expect(buildLoanLedger(loan, [], "2026-01-15").thisMonthStatus).toBe("Due");
  });

  it("applies interest payments oldest month first", () => {
    const paid = buildLoanLedger(
      loan,
      [{ id: 1, type: "interest", amountPaise: 20000, date: "2026-01-15" }],
      "2026-01-16",
    );
    expect(paid.thisMonthStatus).toBe("Paid");
    expect(paid.unpaidInterestPaise).toBe(0);
  });

  it("keeps a partial interest payment overdue", () => {
    const partial = buildLoanLedger(
      loan,
      [{ id: 1, type: "interest", amountPaise: 5000, date: "2026-01-12" }],
      "2026-01-16",
    );
    expect(partial.months[0].unpaidPaise).toBe(15000);
    expect(partial.thisMonthStatus).toBe("Overdue");
  });

  it("recalculates later months after a principal payment", () => {
    const afterPrincipal = buildLoanLedger(
      loan,
      [{ id: 1, type: "principal", amountPaise: 400000, date: "2026-01-20" }],
      "2026-02-16",
    );
    expect(afterPrincipal.months[0].interestDuePaise).toBe(20000);
    expect(afterPrincipal.months[1].interestDuePaise).toBe(12000);
    expect(afterPrincipal.remainingPrincipalPaise).toBe(600000);
    expect(afterPrincipal.unpaidInterestPaise).toBe(32000);
  });
});

describe("reminders", () => {
  it("uses the oldest overdue month", () => {
    const overdue = buildLoanLedger(loan, [], "2026-01-16");
    expect(reminderMonthForLedger(overdue)).toBe("2026-01");
  });

  it("builds a WhatsApp number and message", () => {
    expect(toWhatsAppNumber("98765 43210")).toBe("919876543210");
    expect(
      buildReminderMessage({
        name: "Ramesh",
        amount: "200.00",
        date: "2026-12-15",
        businessName: "Lending",
      }),
    ).toContain("Hello Ramesh");
  });
});
