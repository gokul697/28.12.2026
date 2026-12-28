"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";

export function SetupForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="panel"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending) {
          return;
        }
        const form = new FormData(event.currentTarget);
        setError("");
        setPending(true);
        try {
          await api("/api/setup", {
            method: "POST",
            body: JSON.stringify({
              businessName: String(form.get("businessName") || ""),
              pin: String(form.get("pin") || ""),
              confirmPin: String(form.get("confirmPin") || ""),
            }),
          });
          router.replace("/");
        } catch (err) {
          setPending(false);
          setError(err instanceof Error ? err.message : "Could not save PIN.");
        }
      }}
    >
      {pending ? (
        <p className="alert alert-ok" role="status">
          Saving your PIN. Please wait.
        </p>
      ) : null}
      <div className="field">
        <label htmlFor="businessName">Business name</label>
        <input id="businessName" name="businessName" defaultValue="Lending" required />
      </div>
      <div className="field">
        <label htmlFor="pin">Create a PIN</label>
        <input
          id="pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          pattern="\d{4,8}"
          maxLength={8}
          required
        />
        <p className="helper">Use 4 to 8 digits. You will type this PIN to open the app.</p>
      </div>
      <div className="field">
        <label htmlFor="confirmPin">Type the PIN again</label>
        <input
          id="confirmPin"
          name="confirmPin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          pattern="\d{4,8}"
          maxLength={8}
          required
        />
      </div>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending}>
        {pending ? "Saving PIN..." : "Save PIN and continue"}
      </button>
    </form>
  );
}
