import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ff_session";
const SESSION_HOURS = 12;

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be at least 16 characters.");
  }
  return secret;
}

function sign(value: string): string {
  return createHmac("sha256", sessionSecret()).update(value).digest("hex");
}

export function createSessionValue(): string {
  const expires = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const nonce = randomBytes(16).toString("hex");
  const payload = `${expires}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidSessionValue(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const parts = value.split(".");
  if (parts.length !== 3) {
    return false;
  }
  const payload = `${parts[0]}.${parts[1]}`;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return false;
  }
  const actual = parts[2];
  if (expected.length !== actual.length) {
    return false;
  }
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) {
    return false;
  }
  const expires = Number(parts[0]);
  return Number.isFinite(expires) && expires > Date.now();
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  };
}
