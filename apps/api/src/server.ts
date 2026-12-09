import { createDb, migrate, type Db } from "@ws/db";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { sandboxPaymentAdapter, type PaymentWebhookAdapter } from "./adapters/payments.js";

/** Builds the API from env without listening: used by the local server and the Vercel route handler. */
export async function createServer(env: NodeJS.ProcessEnv = process.env): Promise<{ app: FastifyInstance; db: Db }> {
  const config = loadConfig(env);
  const db = await createDb(config.DATABASE_URL);
  // Embedded PGlite (local dev only) starts empty; real Postgres is migrated by `npm run db:migrate` / the Vercel build.
  if (!config.DATABASE_URL) await migrate(db);
  const adapters: PaymentWebhookAdapter[] = [];
  if (config.WEBHOOK_SECRET_PAYMENTS_SANDBOX) {
    adapters.push(sandboxPaymentAdapter(config.WEBHOOK_SECRET_PAYMENTS_SANDBOX, config.WEBHOOK_TOLERANCE_SECONDS));
  }
  const app = await buildApp({ db, paymentAdapters: adapters, logger: true });
  return { app, db };
}
