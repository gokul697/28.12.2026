const fs = require("fs");
const path = require("path");
const cron = require("node-cron");
const QRCode = require("qrcode");
const { Client, LocalAuth } = require("whatsapp-web.js");
const { get, all, run } = require("./db");
const {
  todayISO,
  monthKey,
  formatRupees,
  buildLoanLedger,
} = require("./interest");

const DEFAULT_MESSAGE =
  "Hello {name}, monthly interest of Rs {amount} was due on {date}. Please pay. — {businessName}";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function digitsOnly(phone) {
  return String(phone || "").replace(/\D/g, "");
}

function toWhatsAppNumber(phone) {
  let digits = digitsOnly(phone);
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

function formatMessageDate(isoDate) {
  if (!isoDate || isoDate.length < 10) {
    return isoDate || "";
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function buildReminderMessage({ name, amount, date, businessName }) {
  return DEFAULT_MESSAGE.replace("{name}", name || "")
    .replace("{amount}", amount || "0.00")
    .replace("{date}", formatMessageDate(date))
    .replace("{businessName}", businessName || "Lending");
}

function reminderMonthForLedger(ledger) {
  if (!ledger || !ledger.overdueMonths || !ledger.overdueMonths.length) {
    return null;
  }
  return ledger.overdueMonths[0].month;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function existingPath(filePath) {
  return filePath && fs.existsSync(filePath) ? filePath : null;
}

function findBrowserExecutable() {
  const candidates = [];
  try {
    candidates.push(require("puppeteer").executablePath());
  } catch (err) {
    // Puppeteer's bundled Chrome is optional when a system browser exists.
  }

  if (process.platform === "win32") {
    const programFiles = process.env.PROGRAMFILES || "C:\\Program Files";
    const programFilesX86 =
      process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env.LOCALAPPDATA || "";
    candidates.push(
      path.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe")
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/microsoft-edge"
    );
  }

  for (const candidate of candidates) {
    const found = existingPath(candidate);
    if (found) {
      return found;
    }
  }
  return null;
}

function createReminderService(db, options = {}) {
  const disableWhatsApp =
    options.disableWhatsApp === true || process.env.WHATSAPP_DISABLED === "1";
  const sendOverride = options.sendMessage;
  const cronSchedule = options.cronSchedule || "0 9 * * *";
  const timezone = options.timezone || "Asia/Kolkata";

  let client = null;
  let starting = false;
  let cronTask = null;
  const state = {
    status: disableWhatsApp ? "disabled" : "starting",
    ready: false,
    qr: null,
    qrDataUrl: null,
    error: null,
    phone: null,
  };

  function publicStatus() {
    return {
      status: state.status,
      ready: state.ready,
      qr: state.qrDataUrl,
      error: state.error,
      phone: state.phone,
      disabled: disableWhatsApp,
    };
  }

  async function setQr(qr) {
    state.qr = qr;
    state.ready = false;
    state.status = "qr";
    state.error = null;
    try {
      state.qrDataUrl = await QRCode.toDataURL(qr, {
        margin: 1,
        width: 320,
        errorCorrectionLevel: "M",
      });
    } catch (err) {
      state.qrDataUrl = null;
      state.error = "Could not draw the WhatsApp QR code.";
    }
  }

  function attachClientEvents(nextClient) {
    nextClient.on("qr", (qr) => {
      starting = false;
      setQr(qr).catch((err) => {
        console.error("WhatsApp QR error:", err);
      });
    });

    nextClient.on("authenticated", () => {
      state.status = "authenticated";
      state.qr = null;
      state.qrDataUrl = null;
      state.error = null;
    });

    nextClient.on("ready", () => {
      starting = false;
      state.ready = true;
      state.status = "ready";
      state.qr = null;
      state.qrDataUrl = null;
      state.error = null;
      state.phone =
        nextClient.info && nextClient.info.wid
          ? nextClient.info.wid.user
          : null;
      console.log("WhatsApp is connected.");
      runMorningCheck({ automatic: true }).catch((err) => {
        console.error("Startup reminder check failed:", err);
      });
    });

    nextClient.on("auth_failure", (message) => {
      state.ready = false;
      state.status = "auth_failure";
      state.error = message || "WhatsApp login failed. Scan the QR again.";
    });

    nextClient.on("disconnected", (reason) => {
      state.ready = false;
      state.status = "disconnected";
      state.phone = null;
      state.error = reason
        ? `WhatsApp disconnected: ${reason}`
        : "WhatsApp disconnected.";
    });
  }

  async function startWhatsApp() {
    if (disableWhatsApp || sendOverride) {
      if (sendOverride) {
        state.status = "ready";
        state.ready = true;
      }
      return;
    }
    if (starting) {
      return;
    }
    starting = true;
    state.status = "starting";
    state.ready = false;
    state.error = null;

    try {
      if (client) {
        try {
          await client.destroy();
        } catch (err) {
          console.error("Could not stop previous WhatsApp session:", err);
        }
        client = null;
      }

      const executablePath = findBrowserExecutable();
      if (!executablePath) {
        throw new Error("Chrome or Edge was not found on this computer.");
      }

      client = new Client({
        authStrategy: new LocalAuth({
          dataPath: path.join(__dirname, ".wwebjs_auth"),
        }),
        puppeteer: {
          headless: true,
          executablePath,
          args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
          ],
        },
      });
      attachClientEvents(client);
      client.initialize().catch((err) => {
        state.ready = false;
        state.status = "error";
        state.error =
          "WhatsApp could not start on this computer. You can try again from Settings.";
        console.error("WhatsApp failed to start:", err);
        starting = false;
      });
    } catch (err) {
      state.ready = false;
      state.status = "error";
      state.error =
        "WhatsApp could not start on this computer. You can try again from Settings.";
      console.error("WhatsApp failed to start:", err);
      starting = false;
    }
  }

  async function restartWhatsApp() {
    if (disableWhatsApp) {
      throw httpError(400, "WhatsApp is turned off on this computer.");
    }
    await startWhatsApp();
    return publicStatus();
  }

  async function sendWhatsAppText(phone, text) {
    if (sendOverride) {
      return sendOverride(phone, text);
    }
    if (disableWhatsApp) {
      throw httpError(503, "WhatsApp is turned off on this computer.");
    }
    if (!state.ready || !client) {
      throw httpError(
        503,
        "WhatsApp is not connected yet. Open Settings and scan the QR code."
      );
    }

    const number = toWhatsAppNumber(phone);
    if (number.length < 10) {
      throw httpError(400, "This borrower does not have a valid WhatsApp number.");
    }

    let chatId = `${number}@c.us`;
    try {
      const registered = await client.getNumberId(number);
      if (registered && registered._serialized) {
        chatId = registered._serialized;
      } else if (!registered) {
        throw httpError(
          400,
          "This number is not on WhatsApp. Check the borrower's phone number."
        );
      }
    } catch (err) {
      if (err.status) {
        throw err;
      }
    }

    await client.sendMessage(chatId, text);
  }

  async function businessName() {
    const row = await get(db, "SELECT value FROM settings WHERE key = ?", [
      "businessName",
    ]);
    return row && row.value ? row.value : "Lending";
  }

  async function reminderAlreadySent(loanId, month) {
    const row = await get(
      db,
      "SELECT id, sent_at FROM reminders WHERE loan_id = ? AND month = ?",
      [loanId, month]
    );
    return row || null;
  }

  async function saveReminderLog(loanId, month) {
    await run(
      db,
      `INSERT INTO reminders (loan_id, month, sent_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(loan_id, month) DO UPDATE SET sent_at = excluded.sent_at`,
      [loanId, month]
    );
  }

  async function loadLoanContext(loanId, today = todayISO()) {
    const loan = await get(
      db,
      `SELECT loans.*, borrowers.name AS borrower_name, borrowers.phone AS borrower_phone
       FROM loans
       JOIN borrowers ON borrowers.id = loans.borrower_id
       WHERE loans.id = ?`,
      [loanId]
    );
    if (!loan) {
      throw httpError(404, "Loan not found.");
    }
    const payments = await all(
      db,
      "SELECT * FROM payments WHERE loan_id = ? ORDER BY date ASC, id ASC",
      [loanId]
    );
    const ledger = buildLoanLedger(loan, payments, today);
    return { loan, ledger, today };
  }

  async function sendLoanReminder(loanId, { automatic = false } = {}) {
    const today = todayISO();
    const { loan, ledger } = await loadLoanContext(loanId, today);
    const month = reminderMonthForLedger(ledger);
    if (!month) {
      throw httpError(400, "This loan has no overdue interest to remind.");
    }

    const existing = await reminderAlreadySent(loan.id, month);
    if (automatic && existing) {
      return {
        skipped: true,
        reason: "already-sent",
        loanId: loan.id,
        month,
        sentAt: existing.sent_at,
      };
    }

    const oldest = ledger.overdueMonths[0];
    const nameForMessage = await businessName();
    const text = buildReminderMessage({
      name: loan.borrower_name,
      amount: formatRupees(ledger.overdueInterestPaise),
      date: oldest.dueDate,
      businessName: nameForMessage,
    });

    await sendWhatsAppText(loan.borrower_phone, text);
    await saveReminderLog(loan.id, month);

    return {
      skipped: false,
      loanId: loan.id,
      month,
      name: loan.borrower_name,
      phone: loan.borrower_phone,
      amount: formatRupees(ledger.overdueInterestPaise),
      dueDate: oldest.dueDate,
      message: text,
    };
  }

  async function listOverdueLoans(today = todayISO()) {
    const loans = await all(
      db,
      `SELECT loans.*, borrowers.name AS borrower_name, borrowers.phone AS borrower_phone
       FROM loans
       JOIN borrowers ON borrowers.id = loans.borrower_id
       WHERE loans.status = 'active'
       ORDER BY loans.id ASC`
    );
    const overdue = [];
    for (const loan of loans) {
      const payments = await all(
        db,
        "SELECT * FROM payments WHERE loan_id = ? ORDER BY date ASC, id ASC",
        [loan.id]
      );
      const ledger = buildLoanLedger(loan, payments, today);
      const month = reminderMonthForLedger(ledger);
      if (!month) {
        continue;
      }
      const sent = await reminderAlreadySent(loan.id, month);
      overdue.push({
        loan,
        ledger,
        month,
        reminderSent: Boolean(sent),
        reminderSentAt: sent ? sent.sent_at : null,
      });
    }
    return overdue;
  }

  async function runMorningCheck({ automatic = true } = {}) {
    const overdue = await listOverdueLoans();
    const results = [];
    if (!state.ready && !sendOverride) {
      return {
        ran: false,
        reason: "whatsapp-not-ready",
        overdueCount: overdue.length,
        results,
      };
    }

    for (const item of overdue) {
      try {
        const result = await sendLoanReminder(item.loan.id, { automatic });
        results.push(result);
      } catch (err) {
        results.push({
          skipped: true,
          loanId: item.loan.id,
          error: err.message,
        });
      }
    }

    return {
      ran: true,
      overdueCount: overdue.length,
      results,
    };
  }

  function startScheduler() {
    if (cronTask) {
      return;
    }
    cronTask = cron.schedule(
      cronSchedule,
      () => {
        runMorningCheck({ automatic: true }).catch((err) => {
          console.error("Morning reminder check failed:", err);
        });
      },
      { timezone }
    );
  }

  async function start() {
    startScheduler();
    startWhatsApp().catch((err) => {
      console.error("WhatsApp startup failed:", err);
    });
  }

  async function reminderMetaForLoan(loanId, ledger) {
    const month = reminderMonthForLedger(ledger);
    if (!month) {
      return { reminderMonth: null, reminderSent: false, reminderSentAt: null };
    }
    const sent = await reminderAlreadySent(loanId, month);
    return {
      reminderMonth: month,
      reminderSent: Boolean(sent),
      reminderSentAt: sent ? sent.sent_at : null,
    };
  }

  return {
    publicStatus,
    start,
    startWhatsApp,
    restartWhatsApp,
    sendLoanReminder,
    runMorningCheck,
    listOverdueLoans,
    reminderMetaForLoan,
    reminderAlreadySent,
    monthKey,
  };
}

module.exports = {
  DEFAULT_MESSAGE,
  digitsOnly,
  toWhatsAppNumber,
  formatMessageDate,
  buildReminderMessage,
  reminderMonthForLedger,
  createReminderService,
  findBrowserExecutable,
};
