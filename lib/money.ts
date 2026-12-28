export function parseRupeesToPaise(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [rupees, fraction = ""] = trimmed.split(".");
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) {
    return null;
  }
  return paise;
}

export function formatRupees(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${rupees}.${fraction}`;
}

export function formatInr(paise: number): string {
  const rupees = Number(formatRupees(paise));
  return rupees.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });
}

export function parsePercentToBps(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [whole, fraction = ""] = trimmed.split(".");
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(bps)) {
    return null;
  }
  return bps;
}

export function formatPercent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = String(bps % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

export function toNumber(value: bigint | number): number {
  const next = typeof value === "bigint" ? Number(value) : value;
  if (!Number.isSafeInteger(next)) {
    throw new Error("Amount is too large to display safely.");
  }
  return next;
}
