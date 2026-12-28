import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { pooledDatabaseUrl } from "./db-url";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

function hostedConnectionString(connectionString: string) {
  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");
  if (isLocal) {
    return connectionString;
  }

  const url = new URL(connectionString);
  // Current pg treats sslmode=require as verify-full. Keep TLS on, and use
  // libpq-compatible require so the Supabase pooler certificate can connect.
  url.searchParams.set("uselibpqcompat", "true");
  if (!url.searchParams.get("sslmode")) {
    url.searchParams.set("sslmode", "require");
  }
  return url.toString();
}

function createPrisma() {
  const rawConnectionString = pooledDatabaseUrl();
  if (!rawConnectionString) {
    throw new Error("DATABASE_URL is not set.");
  }

  const connectionString = hostedConnectionString(rawConnectionString);
  const isLocal =
    connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");

  const pool =
    globalForPrisma.pool ??
    new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 10000,
      query_timeout: 10000,
      statement_timeout: 10000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });

  if (process.env.VERCEL) {
    attachDatabasePool(pool);
  }

  globalForPrisma.pool = pool;
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export function getPrisma() {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrisma();
  }
  return globalForPrisma.prisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    return Reflect.get(getPrisma(), property, receiver);
  },
});
