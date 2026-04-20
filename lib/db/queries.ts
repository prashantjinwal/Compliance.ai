import { Prisma, TaskStatus } from "@prisma/client";
import { addDays, startOfDay, subDays } from "date-fns";

import { TASK_COMPLETED, TASK_STATUS_CHANGED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";
import {
  dashboardDepartments,
  dashboardSeverityOrder,
  type DashboardSeverity
} from "@/lib/utils/dashboard";
import { env } from "@/lib/utils/env";

function vectorLiteral(values: number[]) {
  return `[${values.join(",")}]`;
}

export async function getOrganizationBySlug(slug = env.DEFAULT_ORGANIZATION_SLUG) {
  return prisma.organization.findUnique({
    where: { slug }
  });
}

export async function listOrganizationUsers(organizationId: string) {
  return prisma.user.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" }
  });
}

export async function getUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email }
  });
}

export async function listRegulationsForOrganization(organizationId: string) {
  return prisma.regulation.findMany({
    where: {
      OR: [{ organizationId }, { organizationId: null }]
    },
    orderBy: { publishedDate: "desc" }
  });
}

export async function getRegulationByExternalId(externalId: string) {
  return prisma.regulation.findUnique({
    where: { externalId }
  });
}

export async function listRegulationChunks(regulationId: string) {
  return prisma.regulationChunk.findMany({
    where: { regulationId },
    orderBy: { chunkIndex: "asc" }
  });
}

export async function searchRegulationChunks(
  organizationId: string,
  embedding: number[],
  limit = 5
) {
  return prisma.$queryRaw<
    Array<{
      id: string;
      regulationId: string;
      content: string;
      metadata: Prisma.JsonValue;
      distance: number;
    }>
  >(Prisma.sql`
    SELECT
      rc.id,
      rc."regulationId",
      rc.content,
      rc.metadata,
      rc.embedding <=> ${vectorLiteral(embedding)}::vector AS distance
    FROM "regulation_chunks" rc
    INNER JOIN "regulations" r ON r.id = rc."regulationId"
    WHERE r."organizationId" IS NULL OR r."organizationId" = ${organizationId}::uuid
    ORDER BY rc.embedding <=> ${vectorLiteral(embedding)}::vector
    LIMIT ${limit};
  `);
}

export async function listRiskItemsForOrganization(organizationId: string) {
  return prisma.riskItem.findMany({
    where: { organizationId },
    include: {
      regulation: true,
      tasks: true
    },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }]
  });
}

export async function getRiskItemById(id: string) {
  return prisma.riskItem.findUnique({
    where: { id },
    include: {
      regulation: true,
      organization: true,
      tasks: true
    }
  });
}

export async function listComplianceTasksForOrganization(organizationId: string) {
  return prisma.complianceTask.findMany({
    where: { organizationId },
    include: {
      riskItem: true,
      assignee: true,
      comments: {
        include: {
          author: true
        }
      }
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }]
  });
}

export async function getComplianceTaskById(id: string) {
  return prisma.complianceTask.findUnique({
    where: { id },
    include: {
      riskItem: true,
      organization: true,
      assignee: true,
      comments: {
        include: {
          author: true
        }
      }
    }
  });
}

export async function listTaskComments(taskId: string) {
  return prisma.taskComment.findMany({
    where: { taskId },
    include: {
      author: true
    },
    orderBy: { createdAt: "asc" }
  });
}

export async function listAuditLogsForOrganization(organizationId: string) {
  return prisma.auditLog.findMany({
    where: { organizationId },
    include: {
      user: true
    },
    orderBy: { createdAt: "desc" }
  });
}

export async function listAlertRulesForOrganization(organizationId: string) {
  return prisma.alertRule.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" }
  });
}

export async function listNotificationsForOrganization(organizationId: string) {
  return prisma.notification.findMany({
    where: { organizationId },
    include: {
      user: true
    },
    orderBy: { createdAt: "desc" }
  });
}

export async function listNotificationsForUser(userId: string) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" }
  });
}

export async function getDashboardSnapshot(slug = env.DEFAULT_ORGANIZATION_SLUG) {
  const organization = await prisma.organization.findUnique({
    where: { slug },
    include: {
      regulations: true,
      riskItems: true,
      complianceTasks: true
    }
  });

  if (!organization) {
    return null;
  }

  const openRisks = organization.riskItems.filter((risk) => risk.status !== "CLOSED");
  const overdueTasks = organization.complianceTasks.filter(
    (task) => task.status !== "DONE" && task.dueDate && task.dueDate < new Date()
  );

  return {
    organization,
    metrics: {
      regulations: organization.regulations.length,
      openRiskItems: openRisks.length,
      criticalRiskItems: openRisks.filter((risk) => risk.severity === "CRITICAL").length,
      overdueTasks: overdueTasks.length
    }
  };
}

const activeTaskStatuses: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED"];

const priorityOrder = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3
} as const;

type HeatmapAccumulator = Record<string, Record<DashboardSeverity, number>>;

function createHeatmapSeed(): HeatmapAccumulator {
  return dashboardDepartments.reduce<HeatmapAccumulator>((accumulator, department) => {
    accumulator[department] = {
      INFORMATIONAL: 0,
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0
    };
    return accumulator;
  }, {});
}

export async function getDashboardStats(organizationId: string) {
  const now = new Date();
  const nextWeek = addDays(now, 7);
  const sevenDaysAgo = subDays(now, 7);
  const fourteenDaysAgo = subDays(now, 14);
  const openRiskWhere: Prisma.RiskItemWhereInput = {
    organizationId,
    status: {
      not: "CLOSED"
    }
  };

  const [
    openRisks,
    tasksDueThisWeek,
    regulationsMonitored,
    thisWeekRiskCount,
    previousWeekRiskCount
  ] = await prisma.$transaction([
    prisma.riskItem.findMany({
      where: openRiskWhere,
      select: {
        id: true,
        title: true,
        severity: true,
        score: true,
        status: true,
        deadline: true,
        affectedDepartments: true,
        updatedAt: true,
        regulation: {
          select: {
            title: true
          }
        }
      },
      orderBy: [{ score: "desc" }, { updatedAt: "desc" }]
    }),
    prisma.complianceTask.count({
      where: {
        organizationId,
        status: {
          in: activeTaskStatuses
        },
        dueDate: {
          gte: startOfDay(now),
          lte: nextWeek
        }
      }
    }),
    prisma.regulation.count({
      where: {
        OR: [{ organizationId }, { organizationId: null }]
      }
    }),
    prisma.riskItem.count({
      where: {
        ...openRiskWhere,
        createdAt: {
          gte: sevenDaysAgo
        }
      }
    }),
    prisma.riskItem.count({
      where: {
        ...openRiskWhere,
        createdAt: {
          gte: fourteenDaysAgo,
          lt: sevenDaysAgo
        }
      }
    })
  ]);

  const riskHeatmap = createHeatmapSeed();
  const risksByDepartment: Record<string, number> = {};
  const risksBySeverity = dashboardSeverityOrder.reduce<Record<string, number>>(
    (accumulator, severity) => {
      accumulator[severity] = 0;
      return accumulator;
    },
    {}
  );

  for (const risk of openRisks) {
    risksBySeverity[risk.severity] = (risksBySeverity[risk.severity] ?? 0) + 1;

    const departments =
      risk.affectedDepartments.length > 0 ? risk.affectedDepartments : ["Operations"];

    for (const department of departments) {
      risksByDepartment[department] = (risksByDepartment[department] ?? 0) + 1;

      if (!riskHeatmap[department]) {
        riskHeatmap[department] = {
          INFORMATIONAL: 0,
          LOW: 0,
          MEDIUM: 0,
          HIGH: 0,
          CRITICAL: 0
        };
      }

      riskHeatmap[department][risk.severity] += 1;
    }
  }

  return {
    openRisks: openRisks.length,
    criticalRisks: openRisks.filter((risk) => risk.severity === "CRITICAL" || risk.severity === "HIGH")
      .length,
    tasksDueThisWeek,
    regulationsMonitored,
    weeklyDelta: thisWeekRiskCount - previousWeekRiskCount,
    risksByDepartment,
    risksBySeverity,
    riskHeatmap: Object.entries(riskHeatmap).flatMap(([department, severities]) =>
      dashboardSeverityOrder.map((severity) => ({
        department,
        severity,
        count: severities[severity]
      }))
    ),
    recentAlerts: openRisks.slice(0, 6).map((risk) => ({
      id: risk.id,
      title: risk.title,
      severity: risk.severity,
      score: risk.score,
      status: risk.status,
      affectedDepartments: risk.affectedDepartments,
      regulationTitle: risk.regulation.title,
      updatedAt: risk.updatedAt,
      deadline: risk.deadline
    })),
    criticalAlertCount: openRisks.filter((risk) => risk.score >= 9).length
  };
}

export async function listRegulationsFeed(
  organizationId: string,
  filters: {
    page?: number;
    limit?: number;
    source?: string;
    status?: string;
    jurisdiction?: string;
  }
) {
  const page = Math.max(filters.page ?? 1, 1);
  const limit = Math.min(Math.max(filters.limit ?? 10, 1), 50);
  const skip = (page - 1) * limit;
  const where: Prisma.RegulationWhereInput = {
    OR: [{ organizationId }, { organizationId: null }]
  };

  if (filters.source) {
    where.source = filters.source as never;
  }

  if (filters.status) {
    where.status = filters.status as never;
  }

  if (filters.jurisdiction) {
    where.jurisdiction = {
      contains: filters.jurisdiction,
      mode: "insensitive"
    };
  }

  const [items, total] = await prisma.$transaction([
    prisma.regulation.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ publishedDate: "desc" }, { updatedAt: "desc" }],
      include: {
        riskItems: {
          where: { organizationId },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            score: true,
            severity: true,
            status: true,
            title: true
          }
        }
      }
    }),
    prisma.regulation.count({ where })
  ]);

  return {
    items: items.map((regulation) => ({
      id: regulation.id,
      externalId: regulation.externalId,
      title: regulation.title,
      summary: regulation.summary,
      fullTextExcerpt: regulation.fullText.slice(0, 2400),
      source: regulation.source,
      status: regulation.status,
      jurisdiction: regulation.jurisdiction,
      category: regulation.category,
      sourceUrl: regulation.sourceUrl,
      publishedDate: regulation.publishedDate,
      effectiveDate: regulation.effectiveDate,
      updatedAt: regulation.updatedAt,
      risk: regulation.riskItems[0] ?? null
    })),
    total,
    page,
    limit,
    hasMore: skip + items.length < total
  };
}

export async function listRegulationsByIdsForOrganization(
  organizationId: string,
  regulationIds: string[]
) {
  if (regulationIds.length === 0) {
    return [];
  }

  return prisma.regulation.findMany({
    where: {
      id: {
        in: regulationIds
      },
      OR: [{ organizationId }, { organizationId: null }]
    },
    orderBy: {
      publishedDate: "desc"
    }
  });
}

export async function listTaskQueue(organizationId: string, limit = 8) {
  const tasks = await prisma.complianceTask.findMany({
    where: {
      organizationId,
      status: {
        in: activeTaskStatuses
      }
    },
    take: Math.max(limit * 3, 18),
    include: {
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          image: true
        }
      },
      riskItem: {
        select: {
          id: true,
          title: true,
          severity: true
        }
      }
    }
  });

  const sorted = [...tasks].sort((left, right) => {
    const priorityDifference = priorityOrder[left.priority] - priorityOrder[right.priority];

    if (priorityDifference !== 0) {
      return priorityDifference;
    }

    const leftDue = left.dueDate ? left.dueDate.getTime() : Number.MAX_SAFE_INTEGER;
    const rightDue = right.dueDate ? right.dueDate.getTime() : Number.MAX_SAFE_INTEGER;

    if (leftDue !== rightDue) {
      return leftDue - rightDue;
    }

    return right.createdAt.getTime() - left.createdAt.getTime();
  });

  return {
    items: sorted.slice(0, limit),
    total: tasks.length
  };
}

export async function updateComplianceTaskStatus(params: {
  taskId: string;
  organizationId: string;
  status: TaskStatus;
  userId?: string;
}) {
  const existingTask = await prisma.complianceTask.findFirst({
    where: {
      id: params.taskId,
      organizationId: params.organizationId
    }
  });

  if (!existingTask) {
    return null;
  }

  const completedAt = params.status === "DONE" ? new Date() : null;

  const updatedTask = await prisma.complianceTask.update({
    where: { id: existingTask.id },
    data: {
      status: params.status,
      completedAt
    },
    include: {
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          image: true
        }
      },
      riskItem: {
        select: {
          id: true,
          title: true,
          severity: true
        }
      }
    }
  });

  await logAction({
    organizationId: params.organizationId,
    userId: params.userId,
    action: params.status === "DONE" ? TASK_COMPLETED : TASK_STATUS_CHANGED,
    entityType: "ComplianceTask",
    entityId: existingTask.id,
    before: {
      status: existingTask.status,
      completedAt: existingTask.completedAt
    },
    after: {
      status: updatedTask.status,
      completedAt: updatedTask.completedAt
    }
  });

  return updatedTask;
}
