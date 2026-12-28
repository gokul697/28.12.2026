"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmButton } from "./ConfirmButton";
import { api } from "@/lib/client-api";

type LoanActionsProps = {
  loanId: number;
  remainingPrincipal: string;
  unpaidInterest: string;
  canClose: boolean;
  closed: boolean;
  overdue: boolean;
  borrowerName: string;
  today: string;
};

export function LoanActions({
  loanId,
  remainingPrincipal,
  unpaidInterest,
  canClose,
  closed,
  overdue,
  borrowerName,
  today,
}: LoanActionsProps) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [interestAmount, setInterestAmount] = useState("");
  const [principalAmount, setPrincipalAmount] = useState("");
  const [interestDate, setInterestDate] = useState(today);
  const [principalDate, setPrincipalDate] = useState(today);

  async function savePayment(type: "interest" | "principal", amount: string, date: string) {
    setError("");
    setMessage("");
    await api(`/api/loans/${loanId}/payments`, {
      method: "POST",
      body: JSON.stringify({
        type,
        amount,
        date,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    setMessage("Payment saved.");
    router.refresh();
  }

  if (closed) {
    return <p className="status-line">This loan is closed.</p>;
  }

  return (
    <div className="stack">
      {message ? (
        <p className="alert alert-ok" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      {overdue ? (
        <ConfirmButton
          label="Send reminder"
          title="Send reminder?"
          message={`Open WhatsApp and remind ${borrowerName} about the unpaid interest?`}
          confirmLabel="Yes, open WhatsApp"
          onConfirm={async () => {
            const result = await api<{ whatsappUrl: string }>(
              `/api/loans/${loanId}/remind`,
              { method: "POST", body: "{}" },
            );
            window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
            router.refresh();
          }}
        />
      ) : null}
      <form className="panel" onSubmit={(event) => event.preventDefault()}>
        <h2>Record interest payment</h2>
        <p className="helper">Unpaid interest is ₹{unpaidInterest}.</p>
        <div className="field">
          <label htmlFor="interest-amount">Amount (rupees)</label>
          <input
            id="interest-amount"
            inputMode="decimal"
            value={interestAmount}
            onChange={(event) => setInterestAmount(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="interest-date">Payment date</label>
          <input
            id="interest-date"
            type="date"
            value={interestDate}
            onChange={(event) => setInterestDate(event.target.value)}
          />
        </div>
        <ConfirmButton
          label="Record interest payment"
          title="Record interest payment?"
          message={`Save ₹${interestAmount || "0"} as an interest payment?`}
          confirmLabel="Yes, record payment"
          onConfirm={async () => {
            try {
              await savePayment("interest", interestAmount, interestDate);
              setInterestAmount("");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not save payment.");
            }
          }}
        />
      </form>
      <form className="panel" onSubmit={(event) => event.preventDefault()}>
        <h2>Record principal repayment</h2>
        <p className="helper">Remaining principal is ₹{remainingPrincipal}.</p>
        <div className="field">
          <label htmlFor="principal-amount">Amount (rupees)</label>
          <input
            id="principal-amount"
            inputMode="decimal"
            value={principalAmount}
            onChange={(event) => setPrincipalAmount(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="principal-date">Payment date</label>
          <input
            id="principal-date"
            type="date"
            value={principalDate}
            onChange={(event) => setPrincipalDate(event.target.value)}
          />
        </div>
        <ConfirmButton
          label="Record principal repayment"
          title="Record principal repayment?"
          message={`Save ₹${principalAmount || "0"} as a principal payment?`}
          confirmLabel="Yes, record payment"
          onConfirm={async () => {
            try {
              await savePayment("principal", principalAmount, principalDate);
              setPrincipalAmount("");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not save payment.");
            }
          }}
        />
      </form>
      <section className="panel">
        <h2>Close loan</h2>
        <p>
          {canClose
            ? "Principal is fully repaid. You can close this loan."
            : "Close the loan after the remaining principal is zero."}
        </p>
        <ConfirmButton
          className="btn-danger"
          label="Close loan"
          title="Close this loan?"
          message="This marks the loan as finished. Payment history will stay on file."
          confirmLabel="Yes, close loan"
          disabled={!canClose}
          onConfirm={async () => {
            try {
              await api(`/api/loans/${loanId}/close`, {
                method: "POST",
                body: "{}",
              });
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not close loan.");
            }
          }}
        />
      </section>
    </div>
  );
}
