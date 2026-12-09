import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { accountBalance, createPgliteDb, migrate, type Db } from "@ws/db";
import { buildApp } from "../src/app.js";
import { sandboxPaymentAdapter } from "../src/adapters/payments.js";

const SECRET = "whsec_sandbox_test";
const NOW = new Date("2026-12-09T06:00:00Z");
let db: Db;
let app: FastifyInstance;
let customerId: string;

beforeEach(async () => {
  db = await createPgliteDb();
  await migrate(db);
  app = await buildApp({ db, paymentAdapters: [sandboxPaymentAdapter(SECRET, 300)], now: () => NOW });
  const [c] = await db.query<{ id: string }>(`INSERT INTO customers (phone_e164) VALUES ('+919800000002') RETURNING id`);
  const [p] = await db.query<{ id: string }>(`INSERT INTO products (category, name) VALUES ('etf', 'Test ETF') RETURNING id`);
  customerId = c!.id;
  await db.query(
    `INSERT INTO payments (customer_id, product_id, provider, provider_payment_ref, amount_paise, state) VALUES ($1, $2, 'sandbox', 'pay_abc', 250000, 'pending')`,
    [customerId, p!.id],
  );
});
afterEach(async () => {
  await app.close();
  await db.close();
});

function signed(body: object, opts: { ts?: number; secret?: string } = {}) {
  const raw = JSON.stringify(body);
  const ts = String(opts.ts ?? Math.floor(NOW.getTime() / 1000));
  const sig = createHmac("sha256", opts.secret ?? SECRET).update(`${ts}.${raw}`).digest("hex");
  return { payload: raw, headers: { "content-type": "application/json", "x-sandbox-signature": sig, "x-sandbox-timestamp": ts } };
}

const captured = (id = "evt_100") => ({
  id,
  type: "payment.updated",
  created_at: NOW.toISOString(),
  data: { payment_ref: "pay_abc", amount_paise: "250000", status: "captured" },
});

async function paymentState() {
  const [r] = await db.query<{ state: string }>(`SELECT state FROM payments WHERE provider_payment_ref = 'pay_abc'`);
  return r!.state;
}

describe("health", () => {
  it("responds ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("root lists endpoints instead of 404", async () => {
    const res = await app.inject({ method: "GET", url: "/" });
    expect(res.statusCode).toBe(200);
    expect(res.json().endpoints).toHaveProperty("GET /health");
  });
});

describe("payment webhooks", () => {
  it("valid signed event moves payment to success and posts ledger once", async () => {
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured()) });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ received: true, duplicate: false });
    expect(await paymentState()).toBe("success");
    expect(await accountBalance(db, "CUSTOMER_FUNDS_PAYABLE", customerId)).toBe(-250000n);
  });

  it("duplicate delivery returns 200 duplicate and has no second effect", async () => {
    await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured()) });
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured()) });
    expect(res.json()).toEqual({ received: true, duplicate: true });
    expect(await accountBalance(db, "CUSTOMER_FUNDS_PAYABLE", customerId)).toBe(-250000n);
  });

  it("invalid signature is rejected and NOT stored (cannot squat a real event id)", async () => {
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured(), { secret: "wrong" }) });
    expect(res.statusCode).toBe(401);
    expect(await db.query(`SELECT 1 FROM provider_events`)).toHaveLength(0);
    expect(await paymentState()).toBe("pending");
    // The genuine event with the same id still works afterwards.
    const ok = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured()) });
    expect(ok.json()).toEqual({ received: true, duplicate: false });
  });

  it("old timestamp (replay) is rejected", async () => {
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(captured(), { ts: Math.floor(NOW.getTime() / 1000) - 3600 }) });
    expect(res.statusCode).toBe(401);
    expect(await paymentState()).toBe("pending");
  });

  it("tampered body after signing is rejected", async () => {
    const s = signed(captured());
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", headers: s.headers, payload: s.payload.replace("250000", "999999") });
    expect(res.statusCode).toBe(401);
  });

  it("verified event with wrong amount is stored as evidence but does not change the payment", async () => {
    const ev = captured("evt_bad_amount");
    ev.data.amount_paise = "1";
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/sandbox", ...signed(ev) });
    expect(res.statusCode).toBe(200);
    expect(await paymentState()).toBe("pending");
    const [row] = await db.query<{ processing_result: string }>(`SELECT processing_result FROM provider_events WHERE provider_event_id = 'evt_bad_amount'`);
    expect(row!.processing_result).toMatch(/amount mismatch/);
  });

  it("unknown provider is 404", async () => {
    const res = await app.inject({ method: "POST", url: "/webhooks/payments/nope", ...signed(captured()) });
    expect(res.statusCode).toBe(404);
  });
});

describe("calculators", () => {
  it("fixed-rate returns illustration with ID, not-available label, and is stored", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/calculators/fixed-rate",
      payload: { principal: "100000", monthlyRate: "0.01", months: 12, method: "compound_monthly" },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.id).toMatch(/^ILL-20261209-[0-9A-F]{12}$/);
    expect(body.outputs.maturityValue).toBe("11268250");
    expect(body.labels.join(" ")).toMatch(/not available/);
    const stored = await db.query(`SELECT 1 FROM illustrations WHERE id = $1`, [body.id]);
    expect(stored).toHaveLength(1);
  });

  it("market scenarios return three cases", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/calculators/market-scenarios",
      payload: { lumpSum: "10000", monthlyContribution: "1000", months: 36, annualRates: { negative: "-0.1", flat: "0", positive: "0.12" } },
    });
    expect(res.statusCode).toBe(201);
    expect(Object.keys(res.json().outputs).sort()).toEqual(["flat", "negative", "positive", "totalInvested"]);
  });

  it("caps calculator calls per IP per minute", async () => {
    const call = (ip: string) => app.inject({ method: "POST", url: "/calculators/nope", remoteAddress: ip, payload: {} });
    for (let i = 0; i < 120; i++) expect((await call("10.0.0.1")).statusCode).toBe(404);
    const blocked = await call("10.0.0.1");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("60");
    expect((await call("10.0.0.2")).statusCode).toBe(404);
  });

  it("rejects invalid input with 400", async () => {
    for (const payload of [
      { principal: "-5", monthlyRate: "0.01", months: 12, method: "simple" },
      { principal: "100", monthlyRate: "0.01", months: 0, method: "simple" },
      { principal: "100", monthlyRate: "1e3", months: 12, method: "simple" },
    ]) {
      const res = await app.inject({ method: "POST", url: "/calculators/fixed-rate", payload });
      expect(res.statusCode).toBe(400);
    }
  });
});
