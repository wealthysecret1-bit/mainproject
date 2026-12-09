import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  WEBHOOK_SECRET_PAYMENTS_SANDBOX: z.string().optional(),
  WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cfg = schema.parse(env);
  if ((cfg.NODE_ENV === "staging" || cfg.NODE_ENV === "production") && !cfg.DATABASE_URL) {
    throw new Error("DATABASE_URL is required outside development/test");
  }
  if (cfg.NODE_ENV === "production" && cfg.WEBHOOK_SECRET_PAYMENTS_SANDBOX) {
    throw new Error("sandbox payment provider must not be configured in production");
  }
  return cfg;
}
