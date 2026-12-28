"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmButton } from "./ConfirmButton";
import { api } from "@/lib/client-api";

type BorrowerOption = {
  id: number;
  name: string;
  phone: string;
};

type AddLoanFormProps = {
  borrowers: BorrowerOption[];
  today: string;
};

export function AddLoanForm({ borrowers, today }: AddLoanFormProps) {
  const router = useRouter();
  const [borrowerChoice, setBorrowerChoice] = useState("new");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({
    name: "",
    phone: "",
    principal: "",
    monthlyRate: "",
    startDate: today,
    dueDay: "10",
  });

  const usingExisting = borrowerChoice !== "new";
  const borrowerLabel = useMemo(() => {
    if (!usingExisting) {
      return draft.name || "this borrower";
    }
    return (
      borrowers.find((borrower) => String(borrower.id) === borrowerChoice)?.name ||
      "this borrower"
    );
  }, [borrowerChoice, borrowers, draft.name, usingExisting]);

  return (
    <form className="panel" onSubmit={(event) => event.preventDefault()}>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      {borrowers.length ? (
        <div className="field">
          <label htmlFor="borrowerChoice">Borrower</label>
          <select
            id="borrowerChoice"
            value={borrowerChoice}
            onChange={(event) => setBorrowerChoice(event.target.value)}
          >
            <option value="new">New borrower</option>
            {borrowers.map((borrower) => (
              <option key={borrower.id} value={borrower.id}>
                {borrower.name} · {borrower.phone}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {!usingExisting ? (
        <>
          <div className="field">
            <label htmlFor="name">Borrower name</label>
            <input
              id="name"
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({ ...current, name: event.target.value }))
              }
              required
            />
          </div>
          <div className="field">
            <label htmlFor="phone">WhatsApp number</label>
            <input
              id="phone"
              inputMode="tel"
              value={draft.phone}
              onChange={(event) =>
                setDraft((current) => ({ ...current, phone: event.target.value }))
              }
              required
            />
            <p className="helper">Use at least 10 digits.</p>
          </div>
        </>
      ) : null}
      <div className="field">
        <label htmlFor="principal">Principal (rupees)</label>
        <input
          id="principal"
          inputMode="decimal"
          value={draft.principal}
          onChange={(event) =>
            setDraft((current) => ({ ...current, principal: event.target.value }))
          }
          required
        />
      </div>
      <div className="field">
        <label htmlFor="monthlyRate">Monthly interest %</label>
        <input
          id="monthlyRate"
          inputMode="decimal"
          value={draft.monthlyRate}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              monthlyRate: event.target.value,
            }))
          }
          required
        />
      </div>
      <div className="field">
        <label htmlFor="startDate">Start date</label>
        <input
          id="startDate"
          type="date"
          value={draft.startDate}
          onChange={(event) =>
            setDraft((current) => ({ ...current, startDate: event.target.value }))
          }
          required
        />
      </div>
      <div className="field">
        <label htmlFor="dueDay">Due day of month</label>
        <input
          id="dueDay"
          type="number"
          min={1}
          max={31}
          value={draft.dueDay}
          onChange={(event) =>
            setDraft((current) => ({ ...current, dueDay: event.target.value }))
          }
          required
        />
      </div>
      <ConfirmButton
        label="Save loan"
        title="Save this loan?"
        message={`Lend ₹${draft.principal || "0"} to ${borrowerLabel}?`}
        confirmLabel="Yes, save loan"
        onConfirm={async () => {
          setError("");
          try {
            const payload = usingExisting
              ? {
                  borrowerId: Number(borrowerChoice),
                  principal: draft.principal,
                  monthlyRate: draft.monthlyRate,
                  startDate: draft.startDate,
                  dueDay: Number(draft.dueDay),
                }
              : {
                  name: draft.name,
                  phone: draft.phone,
                  principal: draft.principal,
                  monthlyRate: draft.monthlyRate,
                  startDate: draft.startDate,
                  dueDay: Number(draft.dueDay),
                };
            const created = await api<{ loan: { id: number } }>("/api/loans", {
              method: "POST",
              body: JSON.stringify(payload),
            });
            router.push(`/loans/${created.loan.id}`);
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save loan.");
          }
        }}
      />
    </form>
  );
}
