import { createDb, migrate } from "@ws/db";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { sandboxPaymentAdapter, type PaymentWebhookAdapter } from "./adapters/payments.js";

const config = loadConfig();
const db = await createDb(config.DATABASE_URL);
const applied = await migrate(db);

const adapters: PaymentWebhookAdapter[] = [];
if (config.WEBHOOK_SECRET_PAYMENTS_SANDBOX) {
  adapters.push(sandboxPaymentAdapter(config.WEBHOOK_SECRET_PAYMENTS_SANDBOX, config.WEBHOOK_TOLERANCE_SECONDS));
}

const app = await buildApp({ db, paymentAdapters: adapters, logger: true });
app.log.info({ migrations: applied, providers: adapters.map((a) => a.provider) }, "starting");

const shutdown = async () => {
  await app.close();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: "0.0.0.0" });
