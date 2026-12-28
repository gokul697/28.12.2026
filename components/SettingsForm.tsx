"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";

type SettingsFormProps = {
  businessName: string;
};

export function SettingsForm({ businessName }: SettingsFormProps) {
  const router = useRouter();
  const [name, setName] = useState(businessName);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const preview = `Hello Ramesh, monthly interest of Rs 200.00 was due on 15 Dec 2026. Please pay. — ${name || "Lending"}`;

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
      <form
        className="panel"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          try {
            await api("/api/settings", {
              method: "PUT",
              body: JSON.stringify({ businessName: name }),
            });
            setMessage("Name saved.");
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save name.");
          }
        }}
      >
        <h2>Business name</h2>
        <div className="field">
          <label htmlFor="businessName">Name used in reminder messages</label>
          <input
            id="businessName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
        <button type="submit">Save name</button>
      </form>
      <section className="panel">
        <h2>Reminder message preview</h2>
        <p className="helper">This is the message a borrower would receive.</p>
        <div className="preview">{preview}</div>
      </section>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          await api("/api/logout", { method: "POST", body: "{}" });
          router.replace("/login");
          router.refresh();
        }}
      >
        <button type="submit" className="btn-secondary">
          Log out
        </button>
      </form>
    </div>
  );
}
