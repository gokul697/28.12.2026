const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "finance.db");

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function openDatabase() {
  return new sqlite3.Database(DB_PATH);
}

function run(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) {
        reject(err);
        return;
      }
      resolve(this);
    });
  });
}

function get(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(row);
    });
  });
}

function all(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(rows);
    });
  });
}

async function withTransaction(db, work) {
  await run(db, "BEGIN IMMEDIATE");
  try {
    const result = await work();
    await run(db, "COMMIT");
    return result;
  } catch (err) {
    try {
      await run(db, "ROLLBACK");
    } catch (rollbackErr) {
      err.rollbackError = rollbackErr;
    }
    throw err;
  }
}

async function tableColumns(db, table) {
  return all(db, `PRAGMA table_info(${table})`);
}

function hasColumn(columns, name) {
  return columns.some((column) => column.name === name);
}

async function createPaiseTables(db) {
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS borrowers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  );

  await run(
    db,
    `CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      borrower_id INTEGER NOT NULL,
      principal_paise INTEGER NOT NULL,
      remaining_principal_paise INTEGER NOT NULL,
      monthly_rate_bps INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      due_day INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (borrower_id) REFERENCES borrowers(id)
    )`
  );

  await run(
    db,
    `CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL,
      amount_paise INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('interest', 'principal')),
      date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (loan_id) REFERENCES loans(id)
    )`
  );

  await run(
    db,
    `CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL,
      month TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      FOREIGN KEY (loan_id) REFERENCES loans(id),
      UNIQUE (loan_id, month)
    )`
  );

  await run(
    db,
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )`
  );

  await run(
    db,
    `INSERT OR IGNORE INTO settings (key, value) VALUES ('businessName', 'Lending')`
  );

  await run(
    db,
    "CREATE INDEX IF NOT EXISTS idx_loans_borrower_id ON loans(borrower_id)"
  );
  await run(
    db,
    "CREATE INDEX IF NOT EXISTS idx_payments_loan_id ON payments(loan_id)"
  );
}

async function rebuildRemindersTable(db) {
  const reminderColumns = await tableColumns(db, "reminders");
  if (!reminderColumns.length) {
    return;
  }

  const foreignKeys = await all(db, "PRAGMA foreign_key_list(reminders)");
  const pointsToLoans = foreignKeys.some((fk) => fk.table === "loans");
  if (pointsToLoans) {
    return;
  }

  await run(
    db,
    `CREATE TABLE reminders_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER NOT NULL,
      month TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      FOREIGN KEY (loan_id) REFERENCES loans(id),
      UNIQUE (loan_id, month)
    )`
  );
  await run(
    db,
    `INSERT INTO reminders_new (id, loan_id, month, sent_at)
     SELECT id, loan_id, month, sent_at FROM reminders`
  );
  await run(db, "DROP TABLE reminders");
  await run(db, "ALTER TABLE reminders_new RENAME TO reminders");
}

async function migrateLegacyMoneyColumns(db) {
  const loanColumns = await tableColumns(db, "loans");
  if (!loanColumns.length || hasColumn(loanColumns, "principal_paise")) {
    return;
  }
  if (!hasColumn(loanColumns, "principal")) {
    return;
  }

  await withTransaction(db, async () => {
    await run(db, "ALTER TABLE loans RENAME TO loans_legacy");
    await run(db, "ALTER TABLE payments RENAME TO payments_legacy");

    await run(
      db,
      `CREATE TABLE loans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        borrower_id INTEGER NOT NULL,
        principal_paise INTEGER NOT NULL,
        remaining_principal_paise INTEGER NOT NULL,
        monthly_rate_bps INTEGER NOT NULL,
        start_date TEXT NOT NULL,
        due_day INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (borrower_id) REFERENCES borrowers(id)
      )`
    );

    await run(
      db,
      `CREATE TABLE payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        loan_id INTEGER NOT NULL,
        amount_paise INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('interest', 'principal')),
        date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (loan_id) REFERENCES loans(id)
      )`
    );

    await run(
      db,
      `INSERT INTO loans (
        id, borrower_id, principal_paise, remaining_principal_paise,
        monthly_rate_bps, start_date, due_day, status, created_at
      )
      SELECT
        id,
        borrower_id,
        CAST(ROUND(principal * 100) AS INTEGER),
        CAST(ROUND(remaining_principal * 100) AS INTEGER),
        CAST(ROUND(monthly_rate * 100) AS INTEGER),
        start_date,
        due_day,
        status,
        created_at
      FROM loans_legacy`
    );

    await run(
      db,
      `INSERT INTO payments (id, loan_id, amount_paise, type, date, notes, created_at)
       SELECT
         id,
         loan_id,
         CAST(ROUND(amount * 100) AS INTEGER),
         type,
         date,
         notes,
         created_at
       FROM payments_legacy`
    );

    await run(db, "DROP TABLE payments_legacy");
    await run(db, "DROP TABLE loans_legacy");
  });
}

async function createSchema(db) {
  await run(db, "PRAGMA foreign_keys = OFF");
  await migrateLegacyMoneyColumns(db);
  await createPaiseTables(db);
  await rebuildRemindersTable(db);
  await run(db, "PRAGMA foreign_keys = ON");
}

async function initDb() {
  ensureDataDir();
  const db = openDatabase();
  await createSchema(db);
  return db;
}

module.exports = {
  DATA_DIR,
  DB_PATH,
  ensureDataDir,
  initDb,
  openDatabase,
  run,
  get,
  all,
  withTransaction,
};
