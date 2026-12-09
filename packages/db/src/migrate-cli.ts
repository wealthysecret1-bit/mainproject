// Applies pending migrations. Runs in the Vercel build, before `next build`.
import { createDb, migrate } from "./client.js";

const url = process.env.DATABASE_URL;
if (!url) {
  if (process.env.VERCEL_ENV === "production") throw new Error("DATABASE_URL is not set for production");
  console.log("db:migrate skipped: DATABASE_URL not set");
} else {
  const db = await createDb(url);
  try {
    const applied = await migrate(db);
    console.log(`db:migrate applied ${applied.length}: ${applied.join(", ") || "none pending"}`);
  } finally {
    await db.close();
  }
}
