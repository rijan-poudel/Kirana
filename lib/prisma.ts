import { PrismaClient } from "@prisma/client";
import { formatSqliteUrl, getDatabasePath } from "./paths";

// Ensure DATABASE_URL is initialized if not present in process.env
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = formatSqliteUrl(getDatabasePath());
}

// Reuse a single PrismaClient across hot reloads in development so the SQLite
// connection pool is never exhausted.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaReady?: Promise<void> };

// Whether *this* module evaluation built the client, as opposed to reusing one
// cached on globalThis by an earlier hot reload. This must be captured BEFORE
// the client is stashed below, otherwise the guard at the bottom can never fire.
const isFreshClient = !globalForPrisma.prisma;

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: process.env.DATABASE_URL,
      },
    },
    log: ["error", "warn"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Ensure SQLite runs in WAL mode with fast in-memory cache and normal sync.
// journal_mode is persisted in the database file, but busy_timeout, synchronous,
// cache_size and temp_store are per-connection — so they have to be re-applied
// for every new client, not just in production. Skipping them in dev is what
// caused SQLITE_BUSY errors when a backup ran alongside a sale.
export const prismaReady: Promise<void> = isFreshClient ? (() => {
  // `next build` evaluates route modules while collecting page data, before any
  // request exists. On Vercel there is no reachable SQLite file in that phase,
  // so attempting the PRAGMAs only spammed the deploy log with prisma:error —
  // and locally they would tune a database the build never queries anyway.
  if (process.env.NEXT_PHASE === "phase-production-build") return Promise.resolve();
  const lowMemory = process.env.KIRANA_LOW_MEMORY === "1";
  return prisma
    .$queryRawUnsafe(`PRAGMA busy_timeout = 5000;`)
    .then(() => prisma.$queryRawUnsafe(`PRAGMA journal_mode = WAL;`))
    .then(() => prisma.$queryRawUnsafe(`PRAGMA synchronous = NORMAL;`))
    .then(() => prisma.$queryRawUnsafe(`PRAGMA cache_size = ${lowMemory ? -16000 : -64000};`))
    .then(() => prisma.$queryRawUnsafe(`PRAGMA temp_store = ${lowMemory ? "FILE" : "MEMORY"};`))
    .then(() => {})
    .catch(() => {});
})() : globalForPrisma.prismaReady ?? Promise.resolve();

if (process.env.NODE_ENV !== "production") globalForPrisma.prismaReady = prismaReady;

export default prisma;
