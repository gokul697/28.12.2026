const main = document.getElementById("main");

const DEFAULT_MESSAGE =
  "Hello {name}, monthly interest of Rs {amount} was due on {date}. Please pay. — {businessName}";

let settingsPoll = null;

function todayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "₹0.00";
  }
  return (
    "₹" +
    number.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatDate(iso) {
  if (!iso) {
    return "";
  }
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatMonth(yearMonth) {
  if (!yearMonth) {
    return "";
  }
  const [year, month] = yearMonth.split("-").map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function statusBadge(status) {
  const label = status || "Due";
  return `<span class="status-badge" data-status="${escapeHtml(label)}">${escapeHtml(label)}</span>`;
}

function currentRoute() {
  const hash = (location.hash || "#/").replace(/^#/, "");
  if (hash.startsWith("/loans/")) {
    return { name: "loan", id: hash.slice("/loans/".length) };
  }
  if (hash === "/borrowers") {
    return { name: "borrowers" };
  }
  if (hash === "/add-loan") {
    return { name: "add-loan" };
  }
  if (hash === "/settings") {
    return { name: "settings" };
  }
  return { name: "dashboard" };
}

function markNav() {
  const route = currentRoute();
  const active =
    route.name === "loan" ? "/borrowers" : route.name === "dashboard" ? "/" : `/${route.name}`;
  document.querySelectorAll(".nav a").forEach((link) => {
    if (link.getAttribute("data-route") === active) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data = {};
  try {
    data = await response.json();
  } catch (err) {
    data = {};
  }
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function showMessage(type, text) {
  return `<div class="alert alert-${type}" role="${type === "error" ? "alert" : "status"}">${escapeHtml(text)}</div>`;
}

function renderError(message) {
  main.innerHTML = `${showMessage("error", message)}<p><a class="btn-link" href="#/">Back to dashboard</a></p>`;
}

function stopSettingsPoll() {
  if (settingsPoll) {
    clearInterval(settingsPoll);
    settingsPoll = null;
  }
}

function confirmAction(title, message, confirmLabel, tone) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "dialog-backdrop";
    const confirmClass = tone === "primary" ? "btn-primary" : "btn-danger";
    backdrop.innerHTML = `
      <div class="confirm-box" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div class="dialog-actions">
          <button type="button" class="btn-secondary" data-answer="no">Cancel</button>
          <button type="button" class="${confirmClass}" data-answer="yes">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    const yes = backdrop.querySelector('[data-answer="yes"]');
    const no = backdrop.querySelector('[data-answer="no"]');
    yes.focus();
    function finish(answer) {
      backdrop.remove();
      resolve(answer);
    }
    yes.addEventListener("click", () => finish(true));
    no.addEventListener("click", () => finish(false));
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        finish(false);
      }
    });
  });
}

function whatsappStatusLabel(whatsapp) {
  if (whatsapp.ready) {
    return whatsapp.phone
      ? `Connected as ${whatsapp.phone}`
      : "Connected";
  }
  if (whatsapp.status === "qr") {
    return "Waiting for QR scan";
  }
  if (whatsapp.status === "authenticated") {
    return "Login accepted, finishing connection";
  }
  if (whatsapp.status === "starting") {
    return "Starting WhatsApp";
  }
  if (whatsapp.status === "disabled") {
    return "WhatsApp is turned off";
  }
  if (whatsapp.status === "error" || whatsapp.status === "auth_failure" || whatsapp.status === "disconnected") {
    return "Not connected";
  }
  return "Not connected";
}

async function renderDashboard() {
  const data = await api("/api/dashboard");
  const overdueItems = data.overdue.length
    ? `<ul class="item-list">${data.overdue
        .map(
          (item) => `
            <li class="item">
              <div class="item-head">
                <h3>${escapeHtml(item.name)}</h3>
                ${statusBadge("Overdue")}
              </div>
              <p>Phone: ${escapeHtml(item.phone)}</p>
              <p>Unpaid interest: ${formatMoney(item.overdueInterest)}</p>
              <p>Due date: ${escapeHtml(formatDate(item.dueDate))}</p>
              <p>${
                item.reminderSent
                  ? "A reminder for this overdue month was already sent."
                  : "No reminder has been sent for this overdue month yet."
              }</p>
              <div class="item-actions">
                <a class="btn-link" href="#/loans/${item.loanId}">Open loan</a>
                <button type="button" class="btn-primary" data-remind="${item.loanId}" data-name="${escapeHtml(item.name)}">Send reminder</button>
              </div>
            </li>`
        )
        .join("")}</ul>`
    : `<p class="status-line">No overdue borrowers today.</p>`;

  main.innerHTML = `
    <h1>Dashboard</h1>
    <p class="lead">Today is ${escapeHtml(formatDate(data.today))}.</p>
    <section class="cards" aria-label="This month summary">
      <article class="card">
        <p class="card-label">Total lent</p>
        <p class="card-value">${formatMoney(data.totalLent)}</p>
      </article>
      <article class="card">
        <p class="card-label">Interest expected this month</p>
        <p class="card-value">${formatMoney(data.interestExpectedThisMonth)}</p>
      </article>
      <article class="card">
        <p class="card-label">Paid this month</p>
        <p class="card-value">${formatMoney(data.paidThisMonth)}</p>
      </article>
      <article class="card">
        <p class="card-label">Overdue borrowers</p>
        <p class="card-value">${data.overdueCount}</p>
      </article>
    </section>
    <section class="stack section-gap">
      <h2>Overdue reminders</h2>
      <div id="page-message"></div>
      ${overdueItems}
    </section>
  `;

  main.querySelectorAll("[data-remind]").forEach((button) => {
    button.addEventListener("click", async () => {
      const loanId = button.getAttribute("data-remind");
      const name = button.getAttribute("data-name") || "this borrower";
      const messageBox = document.getElementById("page-message");
      const ok = await confirmAction(
        "Send WhatsApp reminder?",
        `Send a WhatsApp reminder to ${name} now?`,
        "Yes, send reminder",
        "primary"
      );
      if (!ok) {
        return;
      }
      button.disabled = true;
      try {
        await api(`/api/loans/${loanId}/remind`, { method: "POST", body: "{}" });
        messageBox.innerHTML = showMessage("ok", "Reminder sent.");
        await renderDashboard();
        const refreshed = document.getElementById("page-message");
        if (refreshed) {
          refreshed.innerHTML = showMessage("ok", "Reminder sent.");
        }
      } catch (err) {
        messageBox.innerHTML = showMessage("error", err.message);
        button.disabled = false;
      }
    });
  });
}

async function renderBorrowers() {
  const borrowers = await api("/api/borrowers");
  if (!borrowers.length) {
    main.innerHTML = `
      <h1>Borrowers</h1>
      <p class="status-line">No borrowers yet.</p>
      <p><a class="btn-primary" href="#/add-loan">Add loan</a></p>
    `;
    return;
  }

  const items = borrowers
    .map((borrower) => {
      const loans = borrower.loans.length
        ? borrower.loans
            .map(
              (loan) => `
                <p>
                  Loan ${loan.id}: ${formatMoney(loan.remainingPrincipal)} remaining
                  · ${statusBadge(loan.thisMonthStatus)}
                  · <a href="#/loans/${loan.id}">Open loan</a>
                </p>`
            )
            .join("")
        : `<p>No loans yet.</p>`;
      return `
        <li class="item">
          <div class="item-head">
            <h2>${escapeHtml(borrower.name)}</h2>
            ${statusBadge(borrower.thisMonthStatus)}
          </div>
          <p>Phone: ${escapeHtml(borrower.phone)}</p>
          <p>Outstanding principal: ${formatMoney(borrower.outstandingPrincipal)}</p>
          ${loans}
        </li>`;
    })
    .join("");

  main.innerHTML = `
    <h1>Borrowers</h1>
    <p class="lead">Name, phone, outstanding principal, and this month’s status.</p>
    <ul class="item-list">${items}</ul>
  `;
}

async function renderAddLoan() {
  const borrowers = await api("/api/borrowers");
  const borrowerOptions = borrowers
    .map(
      (borrower) =>
        `<option value="${borrower.id}">${escapeHtml(borrower.name)} · ${escapeHtml(borrower.phone)}</option>`
    )
    .join("");

  main.innerHTML = `
    <h1>Add loan</h1>
    <p class="lead">Enter the borrower and the monthly interest details.</p>
    <div id="page-message"></div>
    <form id="add-loan-form" class="panel" novalidate>
      ${
        borrowers.length
          ? `<div class="field">
              <label for="borrowerChoice">Borrower</label>
              <select id="borrowerChoice" name="borrowerChoice">
                <option value="new">New borrower</option>
                ${borrowerOptions}
              </select>
            </div>`
          : ""
      }
      <div id="new-borrower-fields">
        <div class="field">
          <label for="name">Borrower name</label>
          <input id="name" name="name" autocomplete="name" required />
        </div>
        <div class="field">
          <label for="phone">WhatsApp number</label>
          <input id="phone" name="phone" inputmode="tel" autocomplete="tel" required />
          <p class="helper">Use at least 10 digits. A 10-digit number is sent as an India WhatsApp number.</p>
        </div>
      </div>
      <div class="field">
        <label for="principal">Principal (rupees)</label>
        <input id="principal" name="principal" inputmode="decimal" required />
      </div>
      <div class="field">
        <label for="monthlyRate">Monthly interest %</label>
        <input id="monthlyRate" name="monthlyRate" inputmode="decimal" required />
      </div>
      <div class="field">
        <label for="startDate">Start date</label>
        <input id="startDate" name="startDate" type="date" value="${todayISO()}" required />
      </div>
      <div class="field">
        <label for="dueDay">Due day of month</label>
        <input id="dueDay" name="dueDay" type="number" min="1" max="31" value="10" required />
      </div>
      <div class="form-actions">
        <button type="submit">Save loan</button>
        <a class="btn-link" href="#/borrowers">Cancel</a>
      </div>
    </form>
  `;

  const form = document.getElementById("add-loan-form");
  const choice = document.getElementById("borrowerChoice");
  const newFields = document.getElementById("new-borrower-fields");

  function syncBorrowerFields() {
    const usingExisting = choice && choice.value !== "new";
    newFields.classList.toggle("hidden", usingExisting);
    form.name.required = !usingExisting;
    form.phone.required = !usingExisting;
  }

  if (choice) {
    choice.addEventListener("change", syncBorrowerFields);
    syncBorrowerFields();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const messageBox = document.getElementById("page-message");
    const usingExisting = choice && choice.value !== "new";
    const payload = {
      principal: form.principal.value.trim(),
      monthlyRate: form.monthlyRate.value.trim(),
      startDate: form.startDate.value,
      dueDay: Number(form.dueDay.value),
    };
    let borrowerLabel = "";
    if (usingExisting) {
      payload.borrowerId = Number(choice.value);
      borrowerLabel = choice.options[choice.selectedIndex].text;
    } else {
      payload.name = form.name.value.trim();
      payload.phone = form.phone.value.trim();
      borrowerLabel = payload.name;
      if (!payload.name || !payload.phone) {
        messageBox.innerHTML = showMessage("error", "Please fill in every field.");
        return;
      }
    }
    if (!payload.principal || !payload.monthlyRate || !payload.startDate) {
      messageBox.innerHTML = showMessage("error", "Please fill in every field.");
      return;
    }
    const ok = await confirmAction(
      "Save this loan?",
      `Lend ${formatMoney(payload.principal || 0)} to ${borrowerLabel || "this borrower"}?`,
      "Yes, save loan",
      "primary"
    );
    if (!ok) {
      return;
    }
    try {
      const created = await api("/api/loans", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      location.hash = `#/loans/${created.loan.id}`;
    } catch (err) {
      messageBox.innerHTML = showMessage("error", err.message);
    }
  });
}

function paymentForm(id, title, type, amountHint) {
  return `
    <form class="panel payment-form" data-type="${type}">
      <h2>${title}</h2>
      <p class="helper">${amountHint}</p>
      <div class="field">
        <label for="${id}-amount">Amount (rupees)</label>
        <input id="${id}-amount" name="amount" inputmode="decimal" required />
      </div>
      <div class="field">
        <label for="${id}-date">Payment date</label>
        <input id="${id}-date" name="date" type="date" value="${todayISO()}" required />
      </div>
      <div class="field">
        <label for="${id}-notes">Notes (optional)</label>
        <input id="${id}-notes" name="notes" />
      </div>
      <button type="submit">Record ${type} payment</button>
    </form>
  `;
}

async function renderLoan(loanId) {
  const data = await api(`/api/loans/${loanId}`);
  const loan = data.loan;
  const canClose = loan.remainingPrincipalPaise === 0 && loan.status !== "closed";
  const history = data.payments.length
    ? `<ul class="item-list">${data.payments
        .map(
          (payment) => `
            <li class="item">
              <div class="item-head">
                <h3>${escapeHtml(payment.type === "interest" ? "Interest" : "Principal")}</h3>
                <p class="card-value">${formatMoney(payment.amount)}</p>
              </div>
              <p>Date: ${escapeHtml(formatDate(payment.date))}</p>
              <p>Notes: ${escapeHtml(payment.notes || "None")}</p>
            </li>`
        )
        .join("")}</ul>`
    : `<p class="status-line">No payments recorded yet.</p>`;

  const months = data.months.length
    ? `<ul class="item-list">${data.months
        .map(
          (month) => `
            <li class="item">
              <div class="item-head">
                <h3>${escapeHtml(formatMonth(month.month))}</h3>
                ${statusBadge(month.status)}
              </div>
              <p>Due on ${escapeHtml(formatDate(month.dueDate))}</p>
              <p>Interest due: ${formatMoney(month.interestDue)}</p>
              <p>Still unpaid: ${formatMoney(month.unpaid)}</p>
            </li>`
        )
        .join("")}</ul>`
    : `<p class="status-line">No monthly interest rows yet.</p>`;

  main.innerHTML = `
    <p><a href="#/borrowers">Back to borrowers</a></p>
    <h1>${escapeHtml(data.borrower.name)}</h1>
    <div id="page-message"></div>
    <section class="panel">
      <div class="item-head">
        <h2>Loan ${loan.id}</h2>
        ${statusBadge(loan.status === "closed" ? "Closed" : loan.thisMonthStatus)}
      </div>
      <p>Phone: ${escapeHtml(data.borrower.phone)}</p>
      <p>Original principal: ${formatMoney(loan.principal)}</p>
      <p>Remaining principal: ${formatMoney(loan.remainingPrincipal)}</p>
      <p>Monthly interest: ${escapeHtml(loan.monthlyRate)}%</p>
      <p>Start date: ${escapeHtml(formatDate(loan.startDate))}</p>
      <p>Due day: ${loan.dueDay} of each month</p>
      <p>Unpaid interest: ${formatMoney(loan.unpaidInterest)}</p>
      ${
        loan.thisMonthStatus === "Overdue" && loan.status !== "closed"
          ? `<div class="item-actions">
              <button type="button" class="btn-primary" id="loan-remind">Send reminder</button>
            </div>`
          : ""
      }
    </section>
    ${
      loan.status === "closed"
        ? `<p class="status-line">This loan is closed.</p>`
        : `
          ${paymentForm("interest", "Record interest payment", "interest", `Unpaid interest is ${formatMoney(loan.unpaidInterest)}.`)}
          ${paymentForm("principal", "Record principal repayment", "principal", `Remaining principal is ${formatMoney(loan.remainingPrincipal)}.`)}
          <section class="panel">
            <h2>Close loan</h2>
            <p>${
              canClose
                ? "Principal is fully repaid. You can close this loan."
                : "Close the loan after the remaining principal is zero."
            }</p>
            <button type="button" class="btn-danger" id="close-loan" ${canClose ? "" : "disabled"}>Close loan</button>
          </section>
        `
    }
    <section class="stack">
      <h2>Monthly interest</h2>
      ${months}
    </section>
    <section class="stack">
      <h2>Payment history</h2>
      ${history}
    </section>
  `;

  main.querySelectorAll(".payment-form").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const type = form.getAttribute("data-type");
      const amount = form.amount.value.trim();
      const date = form.date.value;
      const notes = form.notes.value.trim();
      const label = type === "interest" ? "interest" : "principal";
      if (!amount || !date) {
        document.getElementById("page-message").innerHTML = showMessage(
          "error",
          "Please enter the amount and payment date."
        );
        return;
      }
      const ok = await confirmAction(
        `Record ${label} payment?`,
        `Save ${formatMoney(amount || 0)} as ${label === "interest" ? "an" : "a"} ${label} payment on ${formatDate(date)}?`,
        "Yes, record payment",
        "primary"
      );
      if (!ok) {
        return;
      }
      try {
        await api(`/api/loans/${loan.id}/payments`, {
          method: "POST",
          body: JSON.stringify({ type, amount, date, notes }),
        });
        await renderLoan(loan.id);
        const messageBox = document.getElementById("page-message");
        if (messageBox) {
          messageBox.innerHTML = showMessage("ok", "Payment saved.");
        }
      } catch (err) {
        document.getElementById("page-message").innerHTML = showMessage("error", err.message);
      }
    });
  });

  const remindButton = document.getElementById("loan-remind");
  if (remindButton) {
    remindButton.addEventListener("click", async () => {
      const ok = await confirmAction(
        "Send WhatsApp reminder?",
        `Send a WhatsApp reminder to ${data.borrower.name} now?`,
        "Yes, send reminder",
        "primary"
      );
      if (!ok) {
        return;
      }
      remindButton.disabled = true;
      try {
        await api(`/api/loans/${loan.id}/remind`, { method: "POST", body: "{}" });
        document.getElementById("page-message").innerHTML = showMessage("ok", "Reminder sent.");
      } catch (err) {
        document.getElementById("page-message").innerHTML = showMessage("error", err.message);
      } finally {
        remindButton.disabled = false;
      }
    });
  }

  const closeButton = document.getElementById("close-loan");
  if (closeButton) {
    closeButton.addEventListener("click", async () => {
      const ok = await confirmAction(
        "Close this loan?",
        "This marks the loan as finished. Payment history will stay on file.",
        "Yes, close loan"
      );
      if (!ok) {
        return;
      }
      try {
        await api(`/api/loans/${loan.id}/close`, { method: "POST", body: "{}" });
        await renderLoan(loan.id);
      } catch (err) {
        document.getElementById("page-message").innerHTML = showMessage("error", err.message);
      }
    });
  }
}

function previewMessage(businessName) {
  return DEFAULT_MESSAGE.replace("{name}", "Ramesh")
    .replace("{amount}", "200.00")
    .replace("{date}", "15 Dec 2026")
    .replace("{businessName}", businessName || "Lending");
}

function whatsappPanelMarkup(whatsapp) {
  let qrMarkup = "";
  if (whatsapp.ready) {
    qrMarkup = `<p>WhatsApp is connected. Reminders can be sent from the dashboard.</p>`;
  } else if (whatsapp.qr) {
    qrMarkup = `
      <p>Open WhatsApp on the phone, tap Linked devices, then scan this QR code.</p>
      <img alt="WhatsApp login QR code" src="${escapeHtml(whatsapp.qr)}" />
    `;
  } else if (whatsapp.error) {
    qrMarkup = `<p>${escapeHtml(whatsapp.error)}</p>`;
  } else {
    qrMarkup = `<p>WhatsApp is starting. The QR code will appear here in a moment.</p>`;
  }

  return `
    <p>Status: ${escapeHtml(whatsappStatusLabel(whatsapp))}</p>
    <div class="qr-box" id="whatsapp-qr">${qrMarkup}</div>
    <div class="item-actions">
      <button type="button" class="btn-secondary" id="restart-whatsapp">Restart WhatsApp login</button>
    </div>
  `;
}

function bindWhatsAppControls() {
  const restart = document.getElementById("restart-whatsapp");
  if (!restart) {
    return;
  }
  restart.addEventListener("click", async () => {
    const messageBox = document.getElementById("page-message");
    restart.disabled = true;
    try {
      const whatsapp = await api("/api/whatsapp/restart", { method: "POST", body: "{}" });
      const panel = document.getElementById("whatsapp-panel");
      if (panel) {
        panel.innerHTML = `<h2>WhatsApp login</h2>${whatsappPanelMarkup(whatsapp)}`;
        bindWhatsAppControls();
      }
      if (messageBox) {
        messageBox.innerHTML = showMessage("ok", "WhatsApp login restarted.");
      }
    } catch (err) {
      if (messageBox) {
        messageBox.innerHTML = showMessage("error", err.message);
      }
      restart.disabled = false;
    }
  });
}

async function refreshWhatsAppPanel() {
  if (currentRoute().name !== "settings") {
    stopSettingsPoll();
    return;
  }
  try {
    const whatsapp = await api("/api/whatsapp");
    const panel = document.getElementById("whatsapp-panel");
    if (!panel) {
      return;
    }
    const statusLine = panel.querySelector(".qr-status");
    const next = whatsappPanelMarkup(whatsapp);
    const currentQr = panel.getAttribute("data-qr") || "";
    const nextQr = whatsapp.qr || "";
    const currentReady = panel.getAttribute("data-ready") || "";
    if (
      currentQr === nextQr &&
      currentReady === String(whatsapp.ready) &&
      statusLine &&
      statusLine.textContent === `Status: ${whatsappStatusLabel(whatsapp)}`
    ) {
      return;
    }
    panel.setAttribute("data-qr", nextQr);
    panel.setAttribute("data-ready", String(whatsapp.ready));
    panel.innerHTML = `<h2>WhatsApp login</h2>${next}`;
    const firstP = panel.querySelector("p");
    if (firstP) {
      firstP.classList.add("qr-status");
    }
    bindWhatsAppControls();
  } catch (err) {
    const panel = document.getElementById("whatsapp-panel");
    if (panel) {
      panel.innerHTML = `<h2>WhatsApp login</h2><p>${escapeHtml(err.message)}</p>`;
    }
  }
}

async function renderSettings() {
  let settings = { businessName: "Lending" };
  try {
    settings = await api("/api/settings");
  } catch (err) {
    settings = { businessName: "Lending" };
  }

  let whatsapp = { status: "starting", qr: null, ready: false };
  try {
    whatsapp = await api("/api/whatsapp");
  } catch (err) {
    whatsapp = { status: "error", qr: null, ready: false, error: err.message };
  }

  main.innerHTML = `
    <h1>Settings</h1>
    <div id="page-message"></div>
    <form id="settings-form" class="panel">
      <h2>Business name</h2>
      <div class="field">
        <label for="businessName">Name used in reminder messages</label>
        <input id="businessName" name="businessName" value="${escapeHtml(settings.businessName)}" required />
      </div>
      <button type="submit">Save name</button>
    </form>
    <section class="panel" id="whatsapp-panel" data-ready="${whatsapp.ready}" data-qr="${escapeHtml(whatsapp.qr || "")}">
      <h2>WhatsApp login</h2>
      ${whatsappPanelMarkup(whatsapp)}
    </section>
    <section class="panel">
      <h2>Reminder message preview</h2>
      <p class="helper">This is the message a borrower would receive.</p>
      <div class="preview" id="message-preview">${escapeHtml(previewMessage(settings.businessName))}</div>
    </section>
  `;

  const statusLine = document.querySelector("#whatsapp-panel p");
  if (statusLine) {
    statusLine.classList.add("qr-status");
  }
  bindWhatsAppControls();
  stopSettingsPoll();
  settingsPoll = setInterval(refreshWhatsAppPanel, 2500);

  const form = document.getElementById("settings-form");
  const nameInput = document.getElementById("businessName");
  nameInput.addEventListener("input", () => {
    document.getElementById("message-preview").textContent = previewMessage(nameInput.value.trim());
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const saved = await api("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ businessName: nameInput.value.trim() }),
      });
      document.getElementById("page-message").innerHTML = showMessage("ok", "Name saved.");
      document.getElementById("message-preview").textContent = previewMessage(saved.businessName);
    } catch (err) {
      document.getElementById("page-message").innerHTML = showMessage("error", err.message);
    }
  });
}

async function render() {
  stopSettingsPoll();
  markNav();
  main.innerHTML = `<p class="status-line">Loading…</p>`;
  const route = currentRoute();
  try {
    if (route.name === "borrowers") {
      await renderBorrowers();
    } else if (route.name === "add-loan") {
      await renderAddLoan();
    } else if (route.name === "loan") {
      if (!/^\d+$/.test(route.id)) {
        renderError("That loan number is not valid.");
        return;
      }
      await renderLoan(route.id);
    } else if (route.name === "settings") {
      await renderSettings();
    } else {
      await renderDashboard();
    }
  } catch (err) {
    renderError(err.message);
  }
}

window.addEventListener("hashchange", render);

function boot() {
  if (!location.hash) {
    location.hash = "#/";
  } else {
    render();
  }
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
