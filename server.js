const express = require("express");
const path = require("path");
const { initDb, run, get, all, withTransaction } = require("./db");
const {
  todayISO,
  isISODate,
  parseRupeesToPaise,
  formatRupees,
  parsePercentToBps,
  formatPercent,
  remainingPrincipalFromPayments,
  buildLoanLedger,
} = require("./interest");
const { createReminderService } = require("./reminders");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

function cleanText(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
}

function digitsOnly(phone) {
  return phone.replace(/\D/g, "");
}

function requireName(name) {
  const cleaned = cleanText(name);
  if (!cleaned) {
    throw httpError(400, "Please enter a name.");
  }
  return cleaned;
}

function requirePhone(phone) {
  const cleaned = cleanText(phone);
  const digits = digitsOnly(cleaned);
  if (digits.length < 10) {
    throw httpError(400, "Please enter a WhatsApp number with at least 10 digits.");
  }
  return cleaned;
}

function optionalNotes(notes) {
  if (notes == null || notes === "") {
    return null;
  }
  if (typeof notes !== "string") {
    throw httpError(400, "Notes must be text.");
  }
  return notes.trim() || null;
}

function requireDueDay(dueDay) {
  const day = Number(dueDay);
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw httpError(400, "Due day must be a day of the month from 1 to 31.");
  }
  return day;
}

function requireStartDate(startDate) {
  const cleaned = cleanText(startDate);
  if (!isISODate(cleaned)) {
    throw httpError(400, "Start date must be a real date in YYYY-MM-DD form.");
  }
  return cleaned;
}

function requirePrincipalPaise(principal) {
  const paise = parseRupeesToPaise(principal);
  if (paise == null || paise <= 0) {
    throw httpError(400, "Principal must be a rupee amount greater than zero.");
  }
  return paise;
}

function requireRateBps(monthlyRate) {
  const bps = parsePercentToBps(monthlyRate);
  if (bps == null || bps <= 0) {
    throw httpError(400, "Monthly interest must be a percent greater than zero.");
  }
  if (bps > 10000) {
    throw httpError(400, "Monthly interest cannot be more than 100%.");
  }
  return bps;
}

function requirePaymentAmountPaise(amount) {
  const paise = parseRupeesToPaise(amount);
  if (paise == null || paise <= 0) {
    throw httpError(400, "Payment amount must be a rupee amount greater than zero.");
  }
  return paise;
}

function paymentDateOrToday(date) {
  if (date == null || date === "") {
    return todayISO();
  }
  const cleaned = cleanText(date);
  if (!isISODate(cleaned)) {
    throw httpError(400, "Payment date must be a real date in YYYY-MM-DD form.");
  }
  if (cleaned > todayISO()) {
    throw httpError(400, "Payment date cannot be in the future.");
  }
  return cleaned;
}

function publicBorrower(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function publicPayment(row) {
  return {
    id: row.id,
    loanId: row.loan_id,
    type: row.type,
    date: row.date,
    notes: row.notes,
    createdAt: row.created_at,
    amountPaise: row.amount_paise,
    amount: formatRupees(row.amount_paise),
  };
}

function publicLoan(loan, borrower, ledger) {
  return {
    id: loan.id,
    borrowerId: loan.borrower_id,
    borrowerName: borrower ? borrower.name : undefined,
    borrowerPhone: borrower ? borrower.phone : undefined,
    principalPaise: loan.principal_paise,
    principal: formatRupees(loan.principal_paise),
    remainingPrincipalPaise: ledger.remainingPrincipalPaise,
    remainingPrincipal: ledger.remainingPrincipal,
    monthlyRateBps: loan.monthly_rate_bps,
    monthlyRate: formatPercent(loan.monthly_rate_bps),
    startDate: loan.start_date,
    dueDay: loan.due_day,
    status: loan.status,
    createdAt: loan.created_at,
    unpaidInterestPaise: ledger.unpaidInterestPaise,
    unpaidInterest: ledger.unpaidInterest,
    overdueInterestPaise: ledger.overdueInterestPaise,
    overdueInterest: ledger.overdueInterest,
    thisMonthStatus: ledger.thisMonthStatus,
    thisMonthInterestDuePaise: ledger.thisMonthInterestDuePaise,
    thisMonthInterestDue: ledger.thisMonthInterestDue,
  };
}

async function getBorrowerOrThrow(db, id) {
  const borrower = await get(db, "SELECT * FROM borrowers WHERE id = ?", [id]);
  if (!borrower) {
    throw httpError(404, "Borrower not found.");
  }
  return borrower;
}

async function getLoanOrThrow(db, id) {
  const loan = await get(db, "SELECT * FROM loans WHERE id = ?", [id]);
  if (!loan) {
    throw httpError(404, "Loan not found.");
  }
  return loan;
}

async function paymentsForLoan(db, loanId) {
  return all(
    db,
    "SELECT * FROM payments WHERE loan_id = ? ORDER BY date ASC, id ASC",
    [loanId]
  );
}

async function loanDetail(db, loanId, today = todayISO()) {
  const loan = await getLoanOrThrow(db, loanId);
  const borrower = await getBorrowerOrThrow(db, loan.borrower_id);
  const payments = await paymentsForLoan(db, loanId);
  const ledger = buildLoanLedger(loan, payments, today);
  return {
    loan: publicLoan(loan, borrower, ledger),
    borrower: publicBorrower(borrower),
    months: ledger.months,
    payments: payments.map(publicPayment),
  };
}

async function summarizeBorrower(db, borrower, today = todayISO()) {
  const loans = await all(
    db,
    "SELECT * FROM loans WHERE borrower_id = ? ORDER BY id ASC",
    [borrower.id]
  );
  const loanSummaries = [];
  let outstandingPaise = 0;
  const statuses = [];

  for (const loan of loans) {
    const payments = await paymentsForLoan(db, loan.id);
    const ledger = buildLoanLedger(loan, payments, today);
    outstandingPaise += ledger.remainingPrincipalPaise;
    statuses.push(ledger.thisMonthStatus);
    loanSummaries.push(publicLoan(loan, borrower, ledger));
  }

  return {
    ...publicBorrower(borrower),
    outstandingPrincipalPaise: outstandingPaise,
    outstandingPrincipal: formatRupees(outstandingPaise),
    thisMonthStatus: loans.length ? overallStatusFromLabels(statuses) : "Paid",
    loans: loanSummaries,
  };
}

function overallStatusFromLabels(statuses) {
  if (statuses.includes("Overdue")) {
    return "Overdue";
  }
  if (statuses.includes("Due")) {
    return "Due";
  }
  return "Paid";
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.get(
  "/api/dashboard",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const today = todayISO();
    const currentMonth = today.slice(0, 7);
    const loans = await all(
      db,
      `SELECT loans.*, borrowers.name AS borrower_name, borrowers.phone AS borrower_phone
       FROM loans
       JOIN borrowers ON borrowers.id = loans.borrower_id
       ORDER BY loans.id ASC`
    );

    let totalLentPaise = 0;
    let outstandingPrincipalPaise = 0;
    let interestExpectedThisMonthPaise = 0;
    const overdue = [];

    for (const loan of loans) {
      const payments = await paymentsForLoan(db, loan.id);
      const ledger = buildLoanLedger(loan, payments, today);
      totalLentPaise += loan.principal_paise;
      outstandingPrincipalPaise += ledger.remainingPrincipalPaise;
      interestExpectedThisMonthPaise += ledger.thisMonthInterestDuePaise;

      if (ledger.overdueMonths.length) {
        const oldest = ledger.overdueMonths[0];
        const reminders = req.app.locals.reminders;
        const reminderMeta = reminders
          ? await reminders.reminderMetaForLoan(loan.id, ledger)
          : { reminderSent: false, reminderSentAt: null, reminderMonth: oldest.month };
        overdue.push({
          loanId: loan.id,
          borrowerId: loan.borrower_id,
          name: loan.borrower_name,
          phone: loan.borrower_phone,
          month: oldest.month,
          dueDate: oldest.dueDate,
          overdueInterestPaise: ledger.overdueInterestPaise,
          overdueInterest: ledger.overdueInterest,
          unpaidInterestPaise: ledger.unpaidInterestPaise,
          unpaidInterest: ledger.unpaidInterest,
          remainingPrincipalPaise: ledger.remainingPrincipalPaise,
          remainingPrincipal: ledger.remainingPrincipal,
          reminderSent: reminderMeta.reminderSent,
          reminderSentAt: reminderMeta.reminderSentAt,
        });
      }
    }

    const paidRows = await all(
      db,
      `SELECT type, SUM(amount_paise) AS total
       FROM payments
       WHERE date LIKE ?
       GROUP BY type`,
      [`${currentMonth}-%`]
    );
    const paidByType = { interest: 0, principal: 0 };
    for (const row of paidRows) {
      paidByType[row.type] = row.total || 0;
    }
    const paidThisMonthPaise = paidByType.interest + paidByType.principal;

    res.json({
      today,
      totalLentPaise,
      totalLent: formatRupees(totalLentPaise),
      outstandingPrincipalPaise,
      outstandingPrincipal: formatRupees(outstandingPrincipalPaise),
      interestExpectedThisMonthPaise,
      interestExpectedThisMonth: formatRupees(interestExpectedThisMonthPaise),
      interestPaidThisMonthPaise: paidByType.interest,
      interestPaidThisMonth: formatRupees(paidByType.interest),
      principalPaidThisMonthPaise: paidByType.principal,
      principalPaidThisMonth: formatRupees(paidByType.principal),
      paidThisMonthPaise,
      paidThisMonth: formatRupees(paidThisMonthPaise),
      overdueCount: overdue.length,
      overdue,
    });
  })
);

app.get(
  "/api/borrowers",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const borrowers = await all(db, "SELECT * FROM borrowers ORDER BY name ASC, id ASC");
    const result = [];
    for (const borrower of borrowers) {
      result.push(await summarizeBorrower(db, borrower));
    }
    res.json(result);
  })
);

app.post(
  "/api/borrowers",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const name = requireName(req.body.name);
    const phone = requirePhone(req.body.phone);
    const notes = optionalNotes(req.body.notes);
    const inserted = await run(
      db,
      "INSERT INTO borrowers (name, phone, notes) VALUES (?, ?, ?)",
      [name, phone, notes]
    );
    const borrower = await getBorrowerOrThrow(db, inserted.lastID);
    res.status(201).json(await summarizeBorrower(db, borrower));
  })
);

app.get(
  "/api/borrowers/:id",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Borrower id is not valid.");
    }
    const borrower = await getBorrowerOrThrow(db, id);
    res.json(await summarizeBorrower(db, borrower));
  })
);

app.patch(
  "/api/borrowers/:id",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Borrower id is not valid.");
    }
    const borrower = await getBorrowerOrThrow(db, id);
    const name = req.body.name == null ? borrower.name : requireName(req.body.name);
    const phone =
      req.body.phone == null ? borrower.phone : requirePhone(req.body.phone);
    const notes =
      req.body.notes === undefined ? borrower.notes : optionalNotes(req.body.notes);
    await run(db, "UPDATE borrowers SET name = ?, phone = ?, notes = ? WHERE id = ?", [
      name,
      phone,
      notes,
      id,
    ]);
    const updated = await getBorrowerOrThrow(db, id);
    res.json(await summarizeBorrower(db, updated));
  })
);

app.get(
  "/api/loans",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const loans = await all(db, "SELECT * FROM loans ORDER BY id DESC");
    const result = [];
    for (const loan of loans) {
      result.push((await loanDetail(db, loan.id)).loan);
    }
    res.json(result);
  })
);

app.post(
  "/api/loans",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const principalPaise = requirePrincipalPaise(req.body.principal);
    const monthlyRateBps = requireRateBps(req.body.monthlyRate);
    const startDate = requireStartDate(req.body.startDate);
    const dueDay = requireDueDay(req.body.dueDay);

    const loanId = await withTransaction(db, async () => {
      let borrowerId = req.body.borrowerId == null ? null : parseId(req.body.borrowerId);
      if (req.body.borrowerId != null && !borrowerId) {
        throw httpError(400, "Borrower id is not valid.");
      }
      if (borrowerId) {
        await getBorrowerOrThrow(db, borrowerId);
      } else {
        const name = requireName(req.body.name);
        const phone = requirePhone(req.body.phone);
        const notes = optionalNotes(req.body.notes);
        const insertedBorrower = await run(
          db,
          "INSERT INTO borrowers (name, phone, notes) VALUES (?, ?, ?)",
          [name, phone, notes]
        );
        borrowerId = insertedBorrower.lastID;
      }

      const insertedLoan = await run(
        db,
        `INSERT INTO loans (
          borrower_id, principal_paise, remaining_principal_paise,
          monthly_rate_bps, start_date, due_day, status
        ) VALUES (?, ?, ?, ?, ?, ?, 'active')`,
        [borrowerId, principalPaise, principalPaise, monthlyRateBps, startDate, dueDay]
      );
      return insertedLoan.lastID;
    });

    res.status(201).json(await loanDetail(db, loanId));
  })
);

app.get(
  "/api/loans/:id",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Loan id is not valid.");
    }
    res.json(await loanDetail(db, id));
  })
);

app.post(
  "/api/loans/:id/close",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Loan id is not valid.");
    }

    await withTransaction(db, async () => {
      const loan = await getLoanOrThrow(db, id);
      const payments = await paymentsForLoan(db, id);
      const remaining = remainingPrincipalFromPayments(
        loan.principal_paise,
        payments
      );
      if (remaining > 0) {
        throw httpError(
          400,
          "This loan still has principal left. Record the remaining principal payment first."
        );
      }
      if (loan.status === "closed") {
        return;
      }
      await run(
        db,
        "UPDATE loans SET status = 'closed', remaining_principal_paise = 0 WHERE id = ?",
        [id]
      );
    });

    res.json(await loanDetail(db, id));
  })
);

app.get(
  "/api/loans/:id/payments",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Loan id is not valid.");
    }
    await getLoanOrThrow(db, id);
    const payments = await paymentsForLoan(db, id);
    res.json(payments.map(publicPayment));
  })
);

app.post(
  "/api/loans/:id/payments",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Loan id is not valid.");
    }

    const type = cleanText(req.body.type);
    if (type !== "interest" && type !== "principal") {
      throw httpError(400, "Payment type must be interest or principal.");
    }
    const amountPaise = requirePaymentAmountPaise(req.body.amount);
    const date = paymentDateOrToday(req.body.date);
    const notes = optionalNotes(req.body.notes);

    await withTransaction(db, async () => {
      const loan = await getLoanOrThrow(db, id);
      if (date < loan.start_date) {
        throw httpError(400, "Payment date cannot be before the loan start date.");
      }

      const payments = await paymentsForLoan(db, id);
      const ledger = buildLoanLedger(loan, payments, todayISO());
      const remaining = remainingPrincipalFromPayments(
        loan.principal_paise,
        payments
      );

      if (type === "principal") {
        if (loan.status === "closed" || remaining <= 0) {
          throw httpError(400, "This loan has no principal left to repay.");
        }
        if (amountPaise > remaining) {
          throw httpError(
            400,
            "Principal payment is more than the remaining principal."
          );
        }
      } else {
        if (amountPaise > ledger.unpaidInterestPaise) {
          throw httpError(
            400,
            "Interest payment is more than the unpaid interest."
          );
        }
      }

      await run(
        db,
        `INSERT INTO payments (loan_id, amount_paise, type, date, notes)
         VALUES (?, ?, ?, ?, ?)`,
        [id, amountPaise, type, date, notes]
      );

      const nextRemaining =
        type === "principal" ? remaining - amountPaise : remaining;
      await run(
        db,
        "UPDATE loans SET remaining_principal_paise = ? WHERE id = ?",
        [nextRemaining, id]
      );
    });

    res.status(201).json(await loanDetail(db, id));
  })
);

app.get(
  "/api/whatsapp",
  asyncHandler(async (req, res) => {
    const reminders = req.app.locals.reminders;
    if (!reminders) {
      res.json({
        status: "starting",
        ready: false,
        qr: null,
        error: null,
        phone: null,
      });
      return;
    }
    res.json(reminders.publicStatus());
  })
);

app.post(
  "/api/whatsapp/restart",
  asyncHandler(async (req, res) => {
    const reminders = req.app.locals.reminders;
    if (!reminders) {
      throw httpError(503, "WhatsApp is still starting.");
    }
    res.json(await reminders.restartWhatsApp());
  })
);

app.post(
  "/api/loans/:id/remind",
  asyncHandler(async (req, res) => {
    const reminders = req.app.locals.reminders;
    if (!reminders) {
      throw httpError(503, "WhatsApp is still starting.");
    }
    const id = parseId(req.params.id);
    if (!id) {
      throw httpError(400, "Loan id is not valid.");
    }
    const result = await reminders.sendLoanReminder(id, { automatic: false });
    res.json(result);
  })
);

app.get(
  "/api/settings",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const row = await get(db, "SELECT value FROM settings WHERE key = ?", [
      "businessName",
    ]);
    res.json({
      businessName: row && row.value ? row.value : "Lending",
    });
  })
);

app.put(
  "/api/settings",
  asyncHandler(async (req, res) => {
    const db = req.app.locals.db;
    const businessName = requireName(req.body.businessName);
    await run(
      db,
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      ["businessName", businessName]
    );
    res.json({ businessName });
  })
);

app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found." });
});

app.use(express.static(path.join(__dirname, "public")));

app.use((err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = err.status || 500;
  if (status >= 500 && !err.status) {
    console.error(err);
  }
  res.status(status).json({
    error: status >= 500 && !err.status ? "Something went wrong." : err.message,
  });
});

async function start() {
  const db = await initDb();
  app.locals.db = db;
  const reminders = createReminderService(db);
  app.locals.reminders = reminders;
  await reminders.start();

  app.listen(PORT, () => {
    console.log(`Lending tracker running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
