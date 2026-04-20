import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";

type AuditPayload = Record<string, unknown>;

function sanitizeAuditValue(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null as unknown as Prisma.InputJsonValue;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeAuditValue(item))
      .filter((item): item is Prisma.InputJsonValue => item !== undefined);
  }

  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, entryValue]) => [key, sanitizeAuditValue(entryValue)] as const)
      .filter((entry): entry is readonly [string, Prisma.InputJsonValue] => entry[1] !== undefined);

    return Object.fromEntries(entries) as Prisma.InputJsonObject;
  }

  return String(value);
}

export async function logAction(params: {
  action: string;
  entityType: string;
  entityId: string;
  userId?: string;
  organizationId: string;
  before?: AuditPayload;
  after?: AuditPayload;
  metadata?: AuditPayload;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        before: params.before ? sanitizeAuditValue(params.before) : undefined,
        after: params.after ? sanitizeAuditValue(params.after) : undefined,
        metadata: params.metadata ? sanitizeAuditValue(params.metadata) : undefined
      }
    });
  } catch (error) {
    console.error("AuditLog insert failed", {
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      organizationId: params.organizationId,
      error
    });
  }
}
