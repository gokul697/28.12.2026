import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import {
  isValidSessionValue,
  SESSION_COOKIE,
} from "./session";

export { SESSION_COOKIE, createSessionValue, sessionCookieOptions } from "./session";

const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) {
    return false;
  }
  const next = scryptSync(pin, salt, 64);
  const current = Buffer.from(hash, "hex");
  if (current.length !== next.length) {
    return false;
  }
  return timingSafeEqual(current, next);
}

export async function readSession(): Promise<boolean> {
  const store = await cookies();
  return isValidSessionValue(store.get(SESSION_COOKIE)?.value);
}

export async function requireSession(): Promise<void> {
  const ok = await readSession();
  if (!ok) {
    throw Object.assign(new Error("Please log in."), { status: 401 });
  }
}

export async function pinIsSet(): Promise<boolean> {
  const row = await prisma.setting.findUnique({ where: { key: "pinHash" } });
  return Boolean(row?.value);
}

export async function tooManyLogins(ip: string): Promise<boolean> {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MS);
  const count = await prisma.loginAttempt.count({
    where: { ip, createdAt: { gte: since } },
  });
  return count >= MAX_ATTEMPTS;
}

export async function recordLoginAttempt(ip: string): Promise<void> {
  await prisma.loginAttempt.create({ data: { ip } });
}
