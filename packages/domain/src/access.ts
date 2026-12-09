/**
 * Staff roles and permissions (PRD §3, §21.3, §35). Least privilege: a role gets only what is listed.
 * Separation-of-duties rules that depend on *who* did the earlier step live in assertDifferentActors.
 */
export const STAFF_ROLES = [
  "field_agent",
  "team_leader",
  "customer_support",
  "operations",
  "finance_maker",
  "finance_checker",
  "compliance_officer",
  "product_admin",
  "super_admin",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PERMISSIONS = [
  "lead.create",
  "lead.view_assigned",
  "lead.assign",
  "illustration.share",
  "ticket.handle",
  "kyc.resolve_exception",
  "offline_collection.record",
  "offline_collection.verify",
  "payout.prepare",
  "payout.approve",
  "reconciliation.prepare",
  "reconciliation.approve",
  "product.edit_catalogue",
  "product.request_activation",
  "product.approve_compliance",
  "product.kill_switch",
  "calculator.configure_assumptions",
  "staff.manage",
  "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  field_agent: ["lead.create", "lead.view_assigned", "illustration.share", "offline_collection.record"],
  team_leader: ["lead.create", "lead.view_assigned", "lead.assign", "illustration.share"],
  customer_support: ["ticket.handle"],
  operations: ["ticket.handle", "kyc.resolve_exception"],
  finance_maker: ["payout.prepare", "reconciliation.prepare"],
  finance_checker: ["offline_collection.verify", "payout.approve", "reconciliation.approve"],
  compliance_officer: ["product.approve_compliance", "product.kill_switch", "audit.view"],
  product_admin: ["product.edit_catalogue", "product.request_activation", "calculator.configure_assumptions"],
  super_admin: ["staff.manage", "product.kill_switch", "audit.view"],
};

export function hasPermission(roles: readonly StaffRole[], permission: Permission): boolean {
  return roles.some((r) => ROLE_PERMISSIONS[r].includes(permission));
}

export class SeparationOfDutiesError extends Error {
  constructor(step: string) {
    super(`${step}: the same person cannot perform both steps`);
    this.name = "SeparationOfDutiesError";
  }
}

/** Maker-checker / four-eyes: e.g. payout preparer vs approver, collection recorder vs verifier. */
export function assertDifferentActors(firstActorId: string, secondActorId: string, step: string): void {
  if (firstActorId === secondActorId) throw new SeparationOfDutiesError(step);
}
