"use client";

import { useState } from "react";

type ConfirmButtonProps = {
  label: string;
  title: string;
  message: string;
  confirmLabel: string;
  className?: string;
  disabled?: boolean;
  onConfirm: () => Promise<void> | void;
};

export function ConfirmButton({
  label,
  title,
  message,
  confirmLabel,
  className = "",
  disabled = false,
  onConfirm,
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || busy}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open ? (
        <div className="dialog-backdrop">
          <div
            className="confirm-box"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <h2 id="confirm-title">{title}</h2>
            <p>{message}</p>
            <div className="form-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onConfirm();
                    setOpen(false);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
