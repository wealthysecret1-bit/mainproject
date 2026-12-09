import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  accountBalance,
  appendAudit,
  applyVerifiedPaymentUpdate,
  checkProductGate,
  createPgliteDb,
  migrate,
  postJournal,
  recordProviderEvent,
  reverseJournal,
  type Db,
} from "../src/index.js";
import { freshDb, seedApproval, seedCustomer, seedProduct, seedStaff } from "./helpers.js";

let db: Db;
beforeEach(async () => {
  db = await freshDb();
});
afterEach(async () => {
  await db.close();
});

const line = (accountCode: string, direction: "debit" | "credit", amount: bigint) => ({ accountCode, direction, amount, currency: "INR" as const });

describe("migrations", () => {
  it("are idempotent", async () => {
    expect(await migrate(db)).toEqual([]);
  });

  it("leave no public table without row level security", async () => {
    const open = await db.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity`,
    );
    // schema_migrations is created by migrate() itself, before 0003 runs on a fresh DB, so it is covered too.
    expect(open.map((r) => r.relname)).toEqual([]);
  });

  it("shut Supabase's public API roles out of every table", async () => {
    const sb = await createPgliteDb();
    try {
      // What a Supabase project grants these roles before our migrations run.
      await sb.exec(`
        CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
        GRANT USAGE ON SCHEMA public TO anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;`);
      await migrate(sb);
      await sb.exec(`CREATE TABLE public.added_later (id int)`);
      for (const role of ["anon", "authenticated"]) {
        await expect(sb.transaction((tx) => tx.exec(`SET LOCAL ROLE ${role}; SELECT * FROM payments`))).rejects.toThrow(/permission denied/);
        await expect(sb.transaction((tx) => tx.exec(`SET LOCAL ROLE ${role}; SELECT * FROM added_later`))).rejects.toThrow(/permission denied/);
      }
    } finally {
      await sb.close();
    }
  });
});

describe("ledger invariants (enforced by Postgres)", () => {
  it("posts a balanced journal and is idempotent per business event", async () => {
    const input = {
      journalType: "test", description: "t", referenceType: "payment", referenceId: "p-1", postedBy: "system:test",
      lines: [line("GATEWAY_RECEIVABLE", "debit", 500n), line("CUSTOMER_FUNDS_PAYABLE", "credit", 500n)],
    };
    const first = await db.transaction((tx) => postJournal(tx, input));
    const second = await db.transaction((tx) => postJournal(tx, input));
    expect(first.created).toBe(true);
    expect(second).toEqual({ journalId: first.journalId, created: false });
    expect(await accountBalance(db, "GATEWAY_RECEIVABLE")).toBe(500n);
  });

  it("rejects an unbalanced journal written directly with SQL (bypassing app code)", async () => {
    await expect(
      db.transaction(async (tx) => {
        const [j] = await tx.query<{ id: string }>(
          `INSERT INTO ledger_journals (journal_type, description, reference_type, reference_id, posted_by) VALUES ('x','x','x','x','x') RETURNING id`,
        );
        await tx.query(`INSERT INTO ledger_entries (journal_id, account_code, direction, amount_paise) VALUES ($1, 'GATEWAY_RECEIVABLE', 'debit', 100)`, [j!.id]);
        await tx.query(`INSERT INTO ledger_entries (journal_id, account_code, direction, amount_paise) VALUES ($1, 'FEE_REVENUE', 'credit', 99)`, [j!.id]);
      }),
    ).rejects.toThrow(/not balanced/);
  });

  it("rejects a journal with no lines", async () => {
    await expect(
      db.query(`INSERT INTO ledger_journals (journal_type, description, reference_type, reference_id, posted_by) VALUES ('x','x','x','y','x')`),
    ).rejects.toThrow(/no lines/);
  });

  it("forbids UPDATE, DELETE and TRUNCATE of posted entries", async () => {
    await db.transaction((tx) =>
      postJournal(tx, { journalType: "t", description: "t", referenceType: "r", referenceId: "1", postedBy: "s", lines: [line("GATEWAY_RECEIVABLE", "debit", 1n), line("FEE_REVENUE", "credit", 1n)] }),
    );
    await expect(db.query(`UPDATE ledger_entries SET amount_paise = 2`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM ledger_entries`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM ledger_journals`)).rejects.toThrow(/append-only/);
    await expect(db.query(`TRUNCATE ledger_entries CASCADE`)).rejects.toThrow(/append-only/);
  });

  it("corrections are linked reversals; a journal can only be reversed once", async () => {
    const approver = await seedStaff(db, "FIN-CHK", ["finance_checker"]);
    const { journalId } = await db.transaction((tx) =>
      postJournal(tx, { journalType: "t", description: "t", referenceType: "r", referenceId: "2", postedBy: "s", lines: [line("GATEWAY_RECEIVABLE", "debit", 700n), line("FEE_REVENUE", "credit", 700n)] }),
    );
    await db.transaction((tx) => reverseJournal(tx, { journalId, reason: "posted to wrong account", postedBy: "staff:maker", approvedBy: approver }));
    expect(await accountBalance(db, "GATEWAY_RECEIVABLE")).toBe(0n);
    await expect(
      db.transaction((tx) => reverseJournal(tx, { journalId, reason: "again", postedBy: "staff:maker", approvedBy: approver })),
    ).rejects.toThrow();
    const rows = await db.query(`SELECT 1 FROM ledger_entries`);
    expect(rows).toHaveLength(4); // original preserved + reversal
  });

  it("staff corrections need a second person to approve them", async () => {
    const maker = await seedStaff(db, "FIN-MKR", ["finance_maker"]);
    const post = (id: string) =>
      db.transaction((tx) =>
        postJournal(tx, { journalType: "t", description: "t", referenceType: "r", referenceId: id, postedBy: "s", lines: [line("GATEWAY_RECEIVABLE", "debit", 5n), line("FEE_REVENUE", "credit", 5n)] }),
      );
    const a = await post("self");
    await expect(
      db.transaction((tx) => reverseJournal(tx, { journalId: a.journalId, reason: "r", postedBy: `staff:${maker}`, approvedBy: maker })),
    ).rejects.toThrow(/check/i);
    const b = await post("unapproved");
    await expect(
      db.transaction((tx) => reverseJournal(tx, { journalId: b.journalId, reason: "r", postedBy: `staff:${maker}` })),
    ).rejects.toThrow(/check/i);
  });
});

describe("audit log", () => {
  it("is hash-chained, append-only and verifiable", async () => {
    await db.transaction(async (tx) => {
      await appendAudit(tx, { actor: "staff:a", action: "x", targetType: "t", targetId: "1", after: { v: 1 } });
      await appendAudit(tx, { actor: "staff:a", action: "y", targetType: "t", targetId: "1", before: { v: 1 }, after: { v: 2 } });
    });
    const [ok] = await db.query<{ broken: string | null }>(`SELECT ws_audit_verify() AS broken`);
    expect(ok!.broken).toBeNull();
    await expect(db.query(`UPDATE audit_log SET action = 'z'`)).rejects.toThrow(/append-only/);
    await expect(db.query(`DELETE FROM audit_log`)).rejects.toThrow(/append-only/);
    await expect(db.query(`TRUNCATE audit_log`)).rejects.toThrow(/append-only/);
  });

  it("detects tampering if someone with superuser disables the trigger", async () => {
    await appendAudit(db, { actor: "staff:a", action: "x", targetType: "t", targetId: "1" });
    await appendAudit(db, { actor: "staff:a", action: "y", targetType: "t", targetId: "1" });
    await db.exec(`ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only; UPDATE audit_log SET action = 'forged' WHERE seq = 1;`);
    const [r] = await db.query<{ broken: string | null }>(`SELECT ws_audit_verify()::text AS broken`);
    expect(r!.broken).toBe("1");
  });
});

describe("product gate in the database", () => {
  it("1% plan cannot leave draft/legal review without a legal opinion (DB constraint)", async () => {
    await expect(seedProduct(db, { category: "fixed_return_plan", state: "approved_for_launch" })).rejects.toThrow(/fixed_return_requires_legal_opinion/);
    const id = await seedProduct(db, { category: "fixed_return_plan", state: "draft" });
    await expect(db.query(`UPDATE products SET state = 'partner_review' WHERE id = $1`, [id])).rejects.toThrow(/fixed_return_requires_legal_opinion/);
  });

  it("approval requester cannot be the compliance approver (dual control)", async () => {
    const p = await seedProduct(db);
    const s = await seedStaff(db, "PA-1", ["product_admin", "compliance_officer"]);
    await expect(seedApproval(db, p, s, s)).rejects.toThrow(/check/i);
  });

  it("approvals are immutable apart from one revocation", async () => {
    const p = await seedProduct(db);
    const req = await seedStaff(db, "PA-2", ["product_admin"]);
    const co = await seedStaff(db, "CO-2", ["compliance_officer"]);
    const a = await seedApproval(db, p, req, co);
    await expect(db.query(`UPDATE product_approvals SET channel = 'cash' WHERE id = $1`, [a])).rejects.toThrow(/immutable/);
    await db.query(`UPDATE product_approvals SET revoked_at = now(), revoked_by = $2, revoke_reason = 'partner withdrew' WHERE id = $1`, [a, co]);
    await expect(db.query(`UPDATE product_approvals SET revoked_at = NULL, revoked_by = NULL WHERE id = $1`, [a])).rejects.toThrow(/immutable/);
    await expect(db.query(`DELETE FROM product_approvals WHERE id = $1`, [a])).rejects.toThrow(/cannot be deleted/);
  });

  it("gate: allowed when approved; blocked by revocation, expiry, kill switch and other channels", async () => {
    const now = new Date();
    const p = await seedProduct(db);
    const req = await seedStaff(db, "PA-3", ["product_admin"]);
    const co = await seedStaff(db, "CO-3", ["compliance_officer"]);
    const a = await seedApproval(db, p, req, co);
    const opts = { action: "transact" as const, channel: "one_time" as const, now };

    expect(await checkProductGate(db, p, opts)).toEqual({ allowed: true });
    expect((await checkProductGate(db, p, { ...opts, channel: "mandate_daily" })).allowed).toBe(false);

    await db.query(`INSERT INTO kill_switches (product_id, action, reason, engaged_by) VALUES ($1, 'transact', 'incident', $2)`, [p, co]);
    expect((await checkProductGate(db, p, opts)).allowed).toBe(false);
    expect((await checkProductGate(db, p, { ...opts, action: "payout" })).allowed).toBe(true);
    await db.query(`UPDATE kill_switches SET released_at = now(), released_by = $1`, [co]);
    expect((await checkProductGate(db, p, opts)).allowed).toBe(true);

    await db.query(`UPDATE product_approvals SET revoked_at = now(), revoked_by = $2, revoke_reason = 'x' WHERE id = $1`, [a, co]);
    expect((await checkProductGate(db, p, opts)).allowed).toBe(false);

    const p2 = await seedProduct(db);
    await seedApproval(db, p2, req, co, "one_time", new Date(Date.now() - 1000).toISOString());
    expect((await checkProductGate(db, p2, opts)).allowed).toBe(false);
  });

  it("platform-wide kill switch blocks every product", async () => {
    const p = await seedProduct(db);
    const req = await seedStaff(db, "PA-4");
    const co = await seedStaff(db, "CO-4");
    await seedApproval(db, p, req, co);
    await db.query(`INSERT INTO kill_switches (product_id, action, reason, engaged_by) VALUES (NULL, 'transact', 'platform incident', $1)`, [co]);
    expect((await checkProductGate(db, p, { action: "transact", channel: "one_time", now: new Date() })).allowed).toBe(false);
  });

  it("complex products cannot be launched", async () => {
    await expect(db.query(`INSERT INTO products (category, name, state, is_complex) VALUES ('etf', 'Leveraged', 'approved_for_launch', true)`)).rejects.toThrow(
      /complex_products_not_launchable/,
    );
  });
});

describe("provider events and payments", () => {
  async function setupPayment(state = "pending") {
    const c = await seedCustomer(db);
    const p = await seedProduct(db);
    await db.query(
      `INSERT INTO payments (customer_id, product_id, provider, provider_payment_ref, amount_paise, state) VALUES ($1, $2, 'sandbox', 'pay_1', 100000, $3)`,
      [c, p, state],
    );
    return c;
  }
  const event = (id: string) => ({ provider: "sandbox", providerEventId: id, eventType: "payment.captured", signatureValid: true, payload: { id }, providerTime: new Date() });
  const update = { provider: "sandbox", providerPaymentRef: "pay_1", newState: "success" as const, amount: 100000n, sourceEventId: "evt_1" };

  it("duplicate webhook delivery is detected and has no second effect", async () => {
    const customer = await setupPayment();
    const first = await db.transaction(async (tx) => {
      const ev = await recordProviderEvent(tx, event("evt_1"));
      return ev.duplicate ? null : applyVerifiedPaymentUpdate(tx, update);
    });
    const second = await db.transaction(async (tx) => {
      const ev = await recordProviderEvent(tx, event("evt_1"));
      return ev.duplicate ? "duplicate" : applyVerifiedPaymentUpdate(tx, update);
    });
    expect(first).toMatchObject({ outcome: "applied", from: "pending", to: "success" });
    expect(second).toBe("duplicate");
    expect(await accountBalance(db, "CUSTOMER_FUNDS_PAYABLE", customer)).toBe(-100000n);
  });

  it("a different event id reporting the same state does not post twice", async () => {
    await setupPayment();
    await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, update));
    const again = await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, { ...update, sourceEventId: "evt_2" }));
    expect(again.outcome).toBe("already_in_state");
    const journals = await db.query(`SELECT 1 FROM ledger_journals`);
    expect(journals).toHaveLength(1);
  });

  it("a provider reversal cancels the money it had recorded as received", async () => {
    const customer = await setupPayment();
    await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, update));
    const r = await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, { ...update, newState: "reversed", sourceEventId: "evt_rev" }));
    expect(r).toMatchObject({ outcome: "applied", to: "reversed" });
    expect(await accountBalance(db, "CUSTOMER_FUNDS_PAYABLE", customer)).toBe(0n);
    expect(await accountBalance(db, "GATEWAY_RECEIVABLE", customer)).toBe(0n);
  });

  it("rejects amount mismatch, unknown refs and illegal transitions", async () => {
    await setupPayment("initiated");
    expect((await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, { ...update, amount: 1n }))).outcome).toBe("rejected");
    expect((await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, { ...update, providerPaymentRef: "nope" }))).outcome).toBe("rejected");
    // initiated -> success skips 'pending': not allowed
    expect((await db.transaction((tx) => applyVerifiedPaymentUpdate(tx, update))).outcome).toBe("rejected");
  });

  it("DB refuses a success payment without verification (e.g. set from a redirect handler)", async () => {
    const c = await seedCustomer(db);
    const p = await seedProduct(db);
    await expect(
      db.query(`INSERT INTO payments (customer_id, product_id, provider, provider_payment_ref, amount_paise, state) VALUES ($1, $2, 'sandbox', 'pay_x', 100, 'success')`, [c, p]),
    ).rejects.toThrow(/check/i);
  });

  it("provider events are immutable evidence", async () => {
    const ev = await recordProviderEvent(db, event("evt_9"));
    await expect(db.query(`UPDATE provider_events SET payload = '{}'::jsonb WHERE id = $1`, [ev.id])).rejects.toThrow(/immutable/);
    await expect(db.query(`DELETE FROM provider_events WHERE id = $1`, [ev.id])).rejects.toThrow(/cannot be deleted/);
  });
});
