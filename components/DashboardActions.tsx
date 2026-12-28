"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmButton } from "./ConfirmButton";
import { api } from "@/lib/client-api";

type DashboardActionsProps = {
  loanId: number;
  name: string;
};

export function DashboardActions({ loanId, name }: DashboardActionsProps) {
  const router = useRouter();
  const [error, setError] = useState("");

  return (
    <div className="actions">
      <Link className="btn-link" href={`/loans/${loanId}`}>
        Open loan
      </Link>
      <ConfirmButton
        label="Send reminder"
        title="Send reminder?"
        message={`Open WhatsApp and remind ${name} about the unpaid interest?`}
        confirmLabel="Yes, open WhatsApp"
        onConfirm={async () => {
          setError("");
          try {
            const result = await api<{ whatsappUrl: string }>(
              `/api/loans/${loanId}/remind`,
              { method: "POST", body: "{}" },
            );
            window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not prepare reminder.");
          }
        }}
      />
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
