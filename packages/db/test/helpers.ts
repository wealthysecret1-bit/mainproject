import { createPgliteDb, migrate, type Db, type Sql } from "../src/index.js";

export async function freshDb(): Promise<Db> {
  const db = await createPgliteDb();
  await migrate(db);
  return db;
}

export async function seedStaff(sql: Sql, code: string, roles: string[] = []): Promise<string> {
  const [s] = await sql.query<{ id: string }>(
    `INSERT INTO staff (staff_code, full_name, work_email, mfa_enrolled) VALUES ($1, $1, $1 || '@ws.test', true) RETURNING id`,
    [code],
  );
  for (const r of roles) await sql.query(`INSERT INTO staff_roles (staff_id, role) VALUES ($1, $2)`, [s!.id, r]);
  return s!.id;
}

export async function seedCustomer(sql: Sql, phone = "+919800000001"): Promise<string> {
  const [c] = await sql.query<{ id: string }>(`INSERT INTO customers (phone_e164) VALUES ($1) RETURNING id`, [phone]);
  return c!.id;
}

export async function seedProduct(sql: Sql, overrides: { category?: string; state?: string; partnerReady?: boolean; legalOpinionRef?: string | null } = {}): Promise<string> {
  const [p] = await sql.query<{ id: string }>(
    `INSERT INTO products (category, name, state, partner_ready, legal_opinion_ref) VALUES ($1, 'Test product', $2, $3, $4) RETURNING id`,
    [overrides.category ?? "etf", overrides.state ?? "approved_for_launch", overrides.partnerReady ?? true, overrides.legalOpinionRef ?? null],
  );
  return p!.id;
}

export async function seedApproval(sql: Sql, productId: string, requestedBy: string, approver: string, channel = "one_time", expiresAt: string | null = null): Promise<string> {
  const [a] = await sql.query<{ id: string }>(
    `INSERT INTO product_approvals (product_id, channel, legal_review_ref, compliance_approved_by, partner_approval_ref, requested_by, approved_at, expires_at)
     VALUES ($1, $2, 'LEGAL-1', $3, 'PARTNER-1', $4, now() - interval '1 day', $5) RETURNING id`,
    [productId, channel, approver, requestedBy, expiresAt],
  );
  return a!.id;
}
