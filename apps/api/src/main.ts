import { migrate } from "@ws/db";
import { loadConfig } from "./config.js";
import { createServer } from "./server.js";

const config = loadConfig();
const { app, db } = await createServer();
const applied = await migrate(db);
app.log.info({ migrations: applied }, "starting");

const shutdown = async () => {
  await app.close();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: "0.0.0.0" });
