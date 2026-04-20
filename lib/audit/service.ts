import { Prisma } from "@prisma/client";

import { formatAuditAction, formatAuditEntity } from "@/lib/audit/formatters";
import { prisma } from "@/lib/db/prisma";

export const AUDIT_PAGE_SIZE = 50;

export type AuditFilters = {
  from?: string;
  to?: string;
  action?: string;
  userId?: string;
  entityType?: string;
  page: number;
};

function normalizeFilterValue(value: string | null) {
  if (!value || value === "all") {
    return undefined;
  }

  return value;
}

function parseDate(value: string | undefined, endOfDay = false) {
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  if (endOfDay) {
    parsed.setHours(23, 59, 59, 999);
  } else {
    parsed.setHours(0, 0, 0, 0);
  }

  return parsed;
}

export function parseAuditFilters(searchParams: URLSearchParams): AuditFilters {
  const rawPage = Number.parseInt(searchParams.get("page") ?? "1", 10);

  return {
    from: normalizeFilterValue(searchParams.get("from")),
    to: normalizeFilterValue(searchParams.get("to")),
    action: normalizeFilterValue(searchParams.get("action")),
    userId: normalizeFilterValue(searchParams.get("userId")),
    entityType: normalizeFilterValue(searchParams.get("entityType")),
    page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1
  };
}

export function buildAuditWhere(
  organizationId: string,
  filters: Pick<AuditFilters, "from" | "to" | "action" | "userId" | "entityType">
) {
  const where: Prisma.AuditLogWhereInput = {
    organizationId
  };

  if (filters.action) {
    where.action = filters.action;
  }

  if (filters.userId) {
    where.userId = filters.userId;
  }

  if (filters.entityType) {
    where.entityType = filters.entityType;
  }

  const from = parseDate(filters.from);
  const to = parseDate(filters.to, true);

  if (from || to) {
    const createdAt: Prisma.DateTimeFilter<"AuditLog"> = {};

    if (from) {
      createdAt.gte = from;
    }

    if (to) {
      createdAt.lte = to;
    }

    where.createdAt = createdAt;
  }

  return where;
}

export async function getAuditLogPage(
  organizationId: string,
  filters: AuditFilters
) {
  const where = buildAuditWhere(organizationId, filters);
  const skip = (filters.page - 1) * AUDIT_PAGE_SIZE;

  const [items, total, actionOptions, entityTypeOptions, users] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            image: true
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      skip,
      take: AUDIT_PAGE_SIZE
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where: { organizationId },
      distinct: ["action"],
      orderBy: { action: "asc" },
      select: { action: true }
    }),
    prisma.auditLog.findMany({
      where: { organizationId },
      distinct: ["entityType"],
      orderBy: { entityType: "asc" },
      select: { entityType: true }
    }),
    prisma.user.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        image: true
      }
    })
  ]);

  const totalPages = Math.max(Math.ceil(total / AUDIT_PAGE_SIZE), 1);

  return {
    items: items.map((item) => ({
      ...item,
      entityLabel: formatAuditEntity(item),
      summary: formatAuditAction(item)
    })),
    pagination: {
      page: filters.page,
      pageSize: AUDIT_PAGE_SIZE,
      total,
      totalPages
    },
    filters: {
      actions: actionOptions.map((option) => option.action),
      entityTypes: entityTypeOptions.map((option) => option.entityType),
      users
    },
    summary: buildAuditSummary(items)
  };
}

export async function getAuditLogsForExport(
  organizationId: string,
  filters: Pick<AuditFilters, "from" | "to" | "action" | "userId" | "entityType">
) {
  const where = buildAuditWhere(organizationId, filters);
  const items = await prisma.auditLog.findMany({
    where,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          image: true
        }
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  return items.map((item) => ({
    ...item,
    entityLabel: formatAuditEntity(item),
    summary: formatAuditAction(item)
  }));
}

export function buildAuditSummary(
  items: Array<{
    action: string;
    userId: string | null;
    entityType: string;
    createdAt: Date;
  }>
) {
  return {
    total: items.length,
    uniqueUsers: new Set(items.map((item) => item.userId).filter(Boolean)).size,
    riskEvents: items.filter((item) => item.entityType === "RiskItem").length,
    taskEvents: items.filter((item) => item.entityType === "ComplianceTask").length,
    latestEventAt: items[0]?.createdAt ?? null
  };
}
