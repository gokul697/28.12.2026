"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";

export function LoginForm() {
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
          await api("/api/login", {
            method: "POST",
            body: JSON.stringify({ pin: String(form.get("pin") || "") }),
          });
          router.replace("/");
        } catch (err) {
          setPending(false);
          setError(err instanceof Error ? err.message : "Could not log in.");
        }
      }}
    >
      {pending ? (
        <p className="alert alert-ok" role="status">
          Checking your PIN. Please wait.
        </p>
      ) : null}
      <div className="field">
        <label htmlFor="pin">Admin PIN</label>
        <input
          id="pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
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
        {pending ? "Opening..." : "Open FinanceFlow"}
      </button>
    </form>
  );
}
