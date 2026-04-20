import { Prisma, TaskPriority, TaskStatus, UserRole, type ComplianceTask, type User } from "@prisma/client";

import { TASK_CREATED, TASKS_AUTO_GENERATED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";

type AnalyzerActionStep = {
  title?: string;
  description?: string;
  owner_role?: string;
  estimated_days?: number;
  priority?: string;
};

type RiskAnalysisPayload = {
  action_steps?: AnalyzerActionStep[];
};

function normalizePriority(priority?: string): TaskPriority {
  switch ((priority ?? "").toUpperCase()) {
    case "URGENT":
      return "URGENT";
    case "HIGH":
      return "HIGH";
    case "LOW":
      return "LOW";
    default:
      return "MEDIUM";
  }
}

function ownerRoleToUserRole(ownerRole: string | undefined): UserRole | null {
  const normalized = (ownerRole ?? "").trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  if (
    normalized.includes("legal") ||
    normalized.includes("counsel") ||
    normalized.includes("attorney")
  ) {
    return "LEGAL_REVIEWER";
  }

  if (
    normalized.includes("it") ||
    normalized.includes("security") ||
    normalized.includes("technology") ||
    normalized.includes("compliance") ||
    normalized.includes("data protection")
  ) {
    return "COMPLIANCE_OFFICER";
  }

  if (normalized.includes("admin") || normalized.includes("executive")) {
    return "ADMIN";
  }

  return null;
}

function daysUntil(date: Date) {
  return Math.ceil((date.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

function calculateDueDate(params: {
  deadline: Date | null;
  estimatedDays: number;
  index: number;
  total: number;
}) {
  if (!params.deadline) {
    return null;
  }

  const totalWindowDays = Math.max(daysUntil(params.deadline), 1);
  const spacing = Math.max(Math.floor(totalWindowDays / Math.max(params.total, 1)), 1);
  const reservedLeadDays = Math.max(params.estimatedDays, 1);
  const dueDate = new Date(params.deadline);
  dueDate.setDate(dueDate.getDate() - Math.max(reservedLeadDays + params.index * spacing, 1));

  return dueDate > params.deadline ? params.deadline : dueDate;
}

function extractActionSteps(aiAnalysis: Prisma.JsonValue): AnalyzerActionStep[] {
  if (!aiAnalysis || typeof aiAnalysis !== "object" || !("action_steps" in aiAnalysis)) {
    return [];
  }

  const actionSteps = (aiAnalysis as RiskAnalysisPayload).action_steps;

  if (!Array.isArray(actionSteps)) {
    return [];
  }

  return actionSteps.filter(
    (step): step is AnalyzerActionStep => Boolean(step) && typeof step === "object"
  );
}

function fallbackTaskSteps(params: {
  title: string;
  impactSummary: string;
}): AnalyzerActionStep[] {
  return [
    {
      title: `Review ${params.title}`,
      description: params.impactSummary,
      owner_role: "Compliance Officer",
      estimated_days: 7,
      priority: "MEDIUM"
    },
    {
      title: `Document remediation plan for ${params.title}`,
      description: "Capture the affected controls, owners, and deadline implications.",
      owner_role: "Compliance Officer",
      estimated_days: 10,
      priority: "HIGH"
    }
  ];
}

function pickActionSteps(score: number, steps: AnalyzerActionStep[], fallbackTitle: string, fallbackSummary: string) {
  const candidateSteps = steps.length > 0 ? steps : fallbackTaskSteps({ title: fallbackTitle, impactSummary: fallbackSummary });

  if (score < 4) {
    return [];
  }

  if (score < 7) {
    return candidateSteps.slice(0, Math.min(candidateSteps.length, 2));
  }

  return candidateSteps;
}

async function notifyAdmins(params: {
  organizationId: string;
  riskItemId: string;
  taskCount: number;
  regulationTitle: string;
}) {
  const admins = await prisma.user.findMany({
    where: {
      organizationId: params.organizationId,
      role: {
        in: ["ADMIN", "COMPLIANCE_OFFICER"]
      }
    },
    select: { id: true }
  });

  if (admins.length === 0) {
    return;
  }

  await prisma.notification.createMany({
    data: admins.map((admin) => ({
      organizationId: params.organizationId,
      userId: admin.id,
      title: "Compliance tasks auto-generated",
      body: `${params.taskCount} tasks were generated for ${params.regulationTitle}.`,
      type: "TASK_DUE",
      data: {
        riskItemId: params.riskItemId,
        taskCount: params.taskCount,
        href: `/risks?riskId=${params.riskItemId}`
      } satisfies Prisma.InputJsonValue
    }))
  });
}

export function suggestTaskAssignee(task: ComplianceTask, orgUsers: User[]): User | null {
  const ownerRole =
    task.actionSteps &&
    typeof task.actionSteps === "object" &&
    "owner_role" in task.actionSteps &&
    typeof task.actionSteps.owner_role === "string"
      ? task.actionSteps.owner_role
      : undefined;

  const targetRole = ownerRoleToUserRole(ownerRole);

  if (!targetRole) {
    return null;
  }

  return orgUsers.find((user) => user.role === targetRole) ?? null;
}

export async function generateTasksFromRisk(riskItemId: string): Promise<ComplianceTask[]> {
  const risk = await prisma.riskItem.findUnique({
    where: { id: riskItemId },
    include: {
      organization: true,
      regulation: {
        select: {
          title: true
        }
      },
      tasks: {
        orderBy: { createdAt: "asc" }
      }
    }
  });

  if (!risk) {
    return [];
  }

  if (risk.score < 4) {
    return [];
  }

  const existingAutoGeneratedTasks = risk.tasks.filter((task) => task.autoGenerated);

  if (existingAutoGeneratedTasks.length > 0) {
    return existingAutoGeneratedTasks;
  }

  const aiActionSteps = extractActionSteps(risk.aiAnalysis);
  const selectedSteps = pickActionSteps(
    risk.score,
    aiActionSteps,
    risk.title,
    risk.impactSummary
  );

  if (selectedSteps.length === 0) {
    return [];
  }

  const deadlineIsUrgent =
    risk.deadline !== null && daysUntil(risk.deadline) < 14;

  const createdTasks = await prisma.$transaction(async (tx) => {
    const tasks: ComplianceTask[] = [];

    for (const [index, step] of selectedSteps.entries()) {
      const estimatedDays = Math.max(1, Math.round(step.estimated_days ?? 7));
      const priority = deadlineIsUrgent
        ? TaskPriority.URGENT
        : normalizePriority(step.priority);
      const dueDate = calculateDueDate({
        deadline: risk.deadline,
        estimatedDays,
        index,
        total: selectedSteps.length
      });

      const task = await tx.complianceTask.create({
        data: {
          riskItemId: risk.id,
          organizationId: risk.organizationId,
          assigneeId: null,
          title: step.title?.trim() || `Review ${risk.title}`,
          description:
            step.description?.trim() ||
            `Follow up on ${risk.title} for ${risk.organization.name}.`,
          priority,
          status: TaskStatus.TODO,
          dueDate,
          actionSteps: {
            title: step.title?.trim() || `Review ${risk.title}`,
            description:
              step.description?.trim() ||
              `Follow up on ${risk.title} for ${risk.organization.name}.`,
            owner_role: step.owner_role?.trim() || "Compliance Officer",
            estimated_days: estimatedDays,
            priority
          } satisfies Prisma.InputJsonValue,
          autoGenerated: true
        }
      });

      tasks.push(task);
    }

    return tasks;
  });

  await logAction({
    organizationId: risk.organizationId,
    action: TASKS_AUTO_GENERATED,
    entityType: "RiskItem",
    entityId: risk.id,
    metadata: {
      taskCount: createdTasks.length,
      deadlineIsUrgent,
      riskScore: risk.score
    }
  });

  await Promise.all(
    createdTasks.map((task) =>
      logAction({
        organizationId: risk.organizationId,
        action: TASK_CREATED,
        entityType: "ComplianceTask",
        entityId: task.id,
        after: {
          title: task.title,
          priority: task.priority,
          status: task.status,
          dueDate: task.dueDate
        },
        metadata: {
          riskItemId: risk.id,
          autoGenerated: true
        }
      })
    )
  );

  await notifyAdmins({
    organizationId: risk.organizationId,
    riskItemId: risk.id,
    taskCount: createdTasks.length,
    regulationTitle: risk.regulation.title
  });

  return createdTasks;
}

export async function regenerateTasksForRisk(riskItemId: string) {
  const risk = await prisma.riskItem.findUnique({
    where: { id: riskItemId },
    select: {
      id: true,
      organizationId: true
    }
  });

  if (!risk) {
    return [];
  }

  await prisma.complianceTask.deleteMany({
    where: {
      riskItemId,
      autoGenerated: true,
      status: "TODO"
    }
  });

  return generateTasksFromRisk(riskItemId);
}
