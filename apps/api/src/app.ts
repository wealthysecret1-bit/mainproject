import Fastify, { type FastifyInstance } from "fastify";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  fixedRateIllustration,
  marketScenarioIllustration,
  recurringContributionIllustration,
  rupeesToPaise,
  type Illustration,
} from "@ws/domain";
import { applyVerifiedPaymentUpdate, markEventProcessed, recordProviderEvent, type Db } from "@ws/db";
import type { PaymentWebhookAdapter } from "./adapters/payments.js";

export interface AppDeps {
  db: Db;
  paymentAdapters: PaymentWebhookAdapter[];
  now?: () => Date;
  logger?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const now = deps.now ?? (() => new Date());
  const app = Fastify({
    logger: deps.logger ?? false,
    bodyLimit: 256 * 1024,
    genReqId: () => randomBytes(8).toString("hex"),
  });

  app.get("/", async () => ({
    service: "wealthysecret-api",
    note: "API only. The web app serves it under /api.",
    endpoints: {
      "GET /health": "liveness + DB check",
      "POST /calculators/fixed-rate": "illustration (fixed-return plan not available)",
      "POST /calculators/recurring": "recurring contribution illustration",
      "POST /calculators/market-scenarios": "negative / flat / positive scenarios",
      "POST /webhooks/payments/:provider": "signed provider webhooks only",
    },
  }));

  app.get("/health", async () => {
    await deps.db.query("SELECT 1");
    return { status: "ok" };
  });

  await app.register(async (scope) => webhookRoutes(scope, deps, now), { prefix: "/webhooks" });
  await app.register(async (scope) => calculatorRoutes(scope, deps, now), { prefix: "/calculators" });
  return app;
}

// ───────────────────────── webhooks ─────────────────────────

async function webhookRoutes(app: FastifyInstance, deps: AppDeps, now: () => Date) {
  // Signatures are computed over the exact bytes received, so keep the raw body.
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
  const adapters = new Map(deps.paymentAdapters.map((a) => [a.provider, a]));

  app.post<{ Params: { provider: string } }>("/payments/:provider", async (req, reply) => {
    const adapter = adapters.get(req.params.provider);
    if (!adapter) return reply.code(404).send({ error: "unknown provider" });
    if (!Buffer.isBuffer(req.body)) return reply.code(415).send({ error: "expected application/json" });

    const parsed = adapter.parse(req.body, req.headers, now());
    if (!parsed.ok) {
      // Invalid events are NOT stored: an attacker must not be able to occupy a real event id.
      req.log.warn({ provider: adapter.provider, reason: parsed.reason }, "webhook rejected");
      return reply.code(parsed.status).send({ error: parsed.reason });
    }

    const result = await deps.db.transaction(async (tx) => {
      const ev = await recordProviderEvent(tx, parsed.event);
      if (ev.duplicate) return { duplicate: true as const };
      if (!parsed.update) {
        await markEventProcessed(tx, ev.id, "ignored: not a payment event");
        return { duplicate: false as const, outcome: "ignored" };
      }
      const r = await applyVerifiedPaymentUpdate(tx, { ...parsed.update, sourceEventId: parsed.event.providerEventId });
      await markEventProcessed(tx, ev.id, r.outcome === "rejected" ? `rejected: ${r.reason}` : r.outcome);
      return { duplicate: false as const, outcome: r.outcome };
    });

    if (result.outcome === "rejected") req.log.error({ provider: adapter.provider, eventId: parsed.event.providerEventId }, "verified webhook could not be applied; needs reconciliation");
    // 200 for duplicates and business rejections: the provider must not retry; rejections go to the exception queue.
    return reply.code(200).send({ received: true, duplicate: result.duplicate });
  });
}

// ───────────────────────── calculators ─────────────────────────

const rupees = z.string().max(20).transform((v, ctx) => {
  try {
    return rupeesToPaise(v);
  } catch {
    ctx.addIssue({ code: "custom", message: "invalid rupee amount" });
    return z.NEVER;
  }
});
const rate = z.string().regex(/^-?(0|[1-9][0-9]*)(\.[0-9]{1,8})?$/, "decimal rate, e.g. 0.08");

const calculators = {
  "fixed-rate": {
    schema: z.object({ principal: rupees, monthlyRate: rate, months: z.number().int(), method: z.enum(["simple", "compound_monthly"]) }),
    run: fixedRateIllustration,
  },
  recurring: {
    schema: z.object({
      contribution: rupees,
      frequency: z.enum(["daily", "weekly", "monthly"]),
      periods: z.number().int(),
      assumedAnnualRate: rate,
      timing: z.enum(["beginning", "end"]),
    }),
    run: recurringContributionIllustration,
  },
  "market-scenarios": {
    schema: z.object({
      lumpSum: rupees,
      monthlyContribution: rupees,
      months: z.number().int(),
      annualRates: z.object({ negative: rate, flat: rate, positive: rate }),
    }),
    run: marketScenarioIllustration,
  },
} as const;

const CALC_LIMIT_PER_MINUTE = 120; // generous: Indian mobile carriers put many people behind one IP

async function calculatorRoutes(app: FastifyInstance, deps: AppDeps, now: () => Date) {
  // Each call stores an illustration row, so cap it per IP to stop a script filling the database.
  // shortcut: per-instance memory, so the real ceiling is limit × warm instances; move to the Vercel WAF or a shared store before launch.
  const hits = new Map<string, { n: number; resetAt: number }>();
  app.addHook("onRequest", async (req, reply) => {
    const t = now().getTime();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
    let h = hits.get(req.ip);
    if (!h || h.resetAt <= t) hits.set(req.ip, (h = { n: 0, resetAt: t + 60_000 }));
    if (++h.n > CALC_LIMIT_PER_MINUTE) {
      return reply.code(429).header("retry-after", String(Math.ceil((h.resetAt - t) / 1000))).send({ error: "Too many calculations. Try again in a minute." });
    }
  });

  app.post<{ Params: { type: string } }>("/:type", async (req, reply) => {
    const calc = calculators[req.params.type as keyof typeof calculators];
    if (!calc) return reply.code(404).send({ error: "unknown calculator" });
    const input = calc.schema.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: "invalid input", issues: input.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });

    let illustration: Illustration<unknown, unknown>;
    try {
      illustration = (calc.run as (i: unknown, n: Date) => Illustration<unknown, unknown>)(input.data, now());
    } catch (err) {
      if (err instanceof RangeError) return reply.code(400).send({ error: err.message });
      throw err;
    }

    const id = `ILL-${now().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(6).toString("hex").toUpperCase()}`;
    const body = jsonSafe({ id, ...illustration });
    await deps.db.query(
      `INSERT INTO illustrations (id, formula_id, formula_version, inputs, outputs, assumptions, labels, computed_at, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, 'anonymous')`,
      [id, body.formulaId, body.formulaVersion, JSON.stringify(body.inputs), JSON.stringify(body.outputs), JSON.stringify(body.assumptions), JSON.stringify(body.labels), body.computedAt],
    );
    return reply.code(201).send(body);
  });
}

/** Money is bigint paise internally; over JSON it travels as a decimal string to avoid precision loss. */
function jsonSafe<T>(value: T): any {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}
