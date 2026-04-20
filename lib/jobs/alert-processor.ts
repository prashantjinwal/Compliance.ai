import { addDays, differenceInCalendarDays } from "date-fns";
import { Prisma, type AlertRule, type RiskItem } from "@prisma/client";

import { ALERT_SENT, WEEKLY_DIGEST_FAILED, WEEKLY_DIGEST_SENT } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";
import {
  sendRiskAlertEmail,
  sendTaskDueReminderEmail,
  sendWeeklyDigestEmail,
  type WeeklyDigestStats
} from "@/lib/notifications/email";
import { sendSlackNotification } from "@/lib/notifications/slack";
import { env } from "@/lib/utils/env";

type TriggeredRule = {
  rule: AlertRule;
  reason: string;
};

function buildRiskHref(riskItemId: string) {
  return `/risks?riskId=${riskItemId}`;
}

function isNewRisk(risk: Pick<RiskItem, "createdAt" | "updatedAt">) {
  return Math.abs(risk.updatedAt.getTime() - risk.createdAt.getTime()) <= 10_000;
}

function evaluateRule(rule: AlertRule, risk: RiskItem) {
  switch (rule.trigger) {
    case "NEW_REGULATION":
      return isNewRisk(risk)
        ? `Triggered because a new regulation risk was created.`
        : null;
    case "RISK_SCORE_ABOVE":
      return rule.threshold !== null && risk.score >= rule.threshold
        ? `Triggered because risk score ${risk.score.toFixed(1)} is above threshold ${rule.threshold.toFixed(1)}.`
        : null;
    case "DEADLINE_APPROACHING":
      return risk.deadline &&
        differenceInCalendarDays(risk.deadline, new Date()) <= 7 &&
        differenceInCalendarDays(risk.deadline, new Date()) >= 0
        ? `Triggered because deadline ${risk.deadline.toISOString()} is within 7 days.`
        : null;
    default:
      return null;
  }
}

function alertBody(rule: AlertRule, risk: RiskItem, regulationTitle: string) {
  return `${rule.name}: ${risk.severity} risk for ${regulationTitle}.`;
}

export async function processAlertsForRisk(riskItemId: string) {
  const risk = await prisma.riskItem.findUnique({
    where: {
      id: riskItemId
    },
    include: {
      organization: true,
      regulation: true
    }
  });

  if (!risk) {
    return {
      processedRules: 0,
      notificationsCreated: 0,
      emailsSent: 0,
      slackSent: 0,
      errors: ["Risk not found."]
    };
  }

  const [rules, recipients] = await Promise.all([
    prisma.alertRule.findMany({
      where: {
        organizationId: risk.organizationId,
        isActive: true
      }
    }),
    prisma.user.findMany({
      where: {
        organizationId: risk.organizationId
      },
      select: {
        id: true,
        email: true
      }
    })
  ]);

  const triggeredRules: TriggeredRule[] = rules
    .map((rule) => {
      const reason = evaluateRule(rule, risk);

      return reason ? { rule, reason } : null;
    })
    .filter((rule): rule is TriggeredRule => Boolean(rule));

  if (triggeredRules.length === 0) {
    return {
      processedRules: 0,
      notificationsCreated: 0,
      emailsSent: 0,
      slackSent: 0,
      errors: []
    };
  }

  let emailsSent = 0;
  let slackSent = 0;
  const errors: string[] = [];

  for (const triggered of triggeredRules) {
    for (const channel of triggered.rule.channels) {
      try {
        if (channel === "email") {
          for (const recipient of recipients) {
            await sendRiskAlertEmail({
              to: recipient.email,
              riskItem: risk,
              organization: risk.organization,
              regulation: risk.regulation
            });
            emailsSent += 1;
          }
        }

        if (channel === "slack" && env.SLACK_WEBHOOK_URL) {
          await sendSlackNotification({
            webhookUrl: env.SLACK_WEBHOOK_URL,
            riskItem: risk,
            regulation: risk.regulation
          });
          slackSent += 1;
        }
      } catch (error) {
        errors.push(
          `${triggered.rule.name}/${channel}: ${
            error instanceof Error ? error.message : "Unknown delivery error"
          }`
        );
      }
    }
  }

  const notifications = recipients.flatMap((recipient) =>
    triggeredRules.map((triggered) => ({
      organizationId: risk.organizationId,
      userId: recipient.id,
      title: `${risk.severity} compliance risk detected`,
      body: alertBody(triggered.rule, risk, risk.regulation.title),
      type: "RISK_ALERT" as const,
      data: {
        href: buildRiskHref(risk.id),
        riskItemId: risk.id,
        regulationId: risk.regulationId,
        ruleId: triggered.rule.id,
        trigger: triggered.rule.trigger,
        reason: triggered.reason
      } satisfies Prisma.InputJsonValue
    }))
  );

  if (notifications.length > 0) {
    await prisma.notification.createMany({
      data: notifications
    });
  }

  await logAction({
    organizationId: risk.organizationId,
    action: ALERT_SENT,
    entityType: "RiskItem",
    entityId: risk.id,
    after: {
      triggeredRuleIds: triggeredRules.map((item) => item.rule.id),
      emailsSent,
      slackSent,
      notificationCount: notifications.length
    },
    metadata: {
      errors,
      channelCount: emailsSent + slackSent
    }
  });

  return {
    processedRules: triggeredRules.length,
    notificationsCreated: notifications.length,
    emailsSent,
    slackSent,
    errors
  };
}

export async function sendWeeklyDigests() {
  const organizations = await prisma.organization.findMany({
    include: {
      users: {
        where: {
          role: {
            in: ["ADMIN", "COMPLIANCE_OFFICER", "LEGAL_REVIEWER"]
          }
        }
      }
    }
  });

  const since = addDays(new Date(), -7);
  let emailsSent = 0;

  for (const organization of organizations) {
    const [newRegulations, newRisks, tasksCompleted, upcomingDeadlines] = await Promise.all([
      prisma.regulation.count({
        where: {
          OR: [{ organizationId: organization.id }, { organizationId: null }],
          createdAt: {
            gte: since
          }
        }
      }),
      prisma.riskItem.count({
        where: {
          organizationId: organization.id,
          createdAt: {
            gte: since
          }
        }
      }),
      prisma.complianceTask.count({
        where: {
          organizationId: organization.id,
          completedAt: {
            gte: since
          }
        }
      }),
      prisma.complianceTask.count({
        where: {
          organizationId: organization.id,
          dueDate: {
            gte: new Date(),
            lte: addDays(new Date(), 7)
          },
          status: {
            in: ["TODO", "IN_PROGRESS", "BLOCKED"]
          }
        }
      })
    ]);

    const weekStats: WeeklyDigestStats = {
      newRegulations,
      newRisks,
      tasksCompleted,
      upcomingDeadlines
    };

    for (const user of organization.users) {
      try {
        await sendWeeklyDigestEmail({
          to: user.email,
          organization,
          weekStats
        });
        emailsSent += 1;
      } catch (error) {
        await logAction({
          organizationId: organization.id,
          userId: user.id,
          action: WEEKLY_DIGEST_FAILED,
          entityType: "Notification",
          entityId: user.id,
          metadata: {
            error: error instanceof Error ? error.message : "Unknown digest error"
          }
        });
      }
    }

    await logAction({
      organizationId: organization.id,
      action: WEEKLY_DIGEST_SENT,
      entityType: "Notification",
      entityId: organization.id,
      metadata: {
        recipients: organization.users.length,
        weekStats
      }
    });
  }

  return {
    organizationsProcessed: organizations.length,
    emailsSent
  };
}

export async function sendDeadlineReminders() {
  const now = new Date();
  const tomorrow = addDays(now, 1);
  const tasks = await prisma.complianceTask.findMany({
    where: {
      dueDate: {
        gte: now,
        lte: tomorrow
      },
      status: {
        in: ["TODO", "IN_PROGRESS", "BLOCKED"]
      }
    },
    include: {
      organization: true,
      riskItem: {
        select: {
          id: true,
          title: true
        }
      },
      assignee: {
        select: {
          id: true,
          email: true,
          name: true
        }
      }
    }
  });

  let emailsSent = 0;
  let notificationsCreated = 0;

  for (const task of tasks) {
    const recipients = task.assignee
      ? [task.assignee]
      : await prisma.user.findMany({
          where: {
            organizationId: task.organizationId,
            role: {
              in: ["ADMIN", "COMPLIANCE_OFFICER"]
            }
          },
          select: {
            id: true,
            email: true,
            name: true
          }
        });

    for (const recipient of recipients) {
      await sendTaskDueReminderEmail({
        to: recipient.email,
        task: {
          ...task,
          riskItem: task.riskItem
        },
        dueDate: task.dueDate ?? tomorrow
      });
      emailsSent += 1;
    }

    if (recipients.length > 0) {
      await prisma.notification.createMany({
        data: recipients.map((recipient) => ({
          organizationId: task.organizationId,
          userId: recipient.id,
          title: "Compliance task due soon",
          body: `${task.title} is due ${task.dueDate?.toISOString().slice(0, 10) ?? "soon"}.`,
          type: "TASK_DUE",
          data: {
            href: `/tasks?taskId=${task.id}`,
            taskId: task.id,
            riskItemId: task.riskItemId
          } satisfies Prisma.InputJsonValue
        }))
      });
      notificationsCreated += recipients.length;
    }

    await logAction({
      organizationId: task.organizationId,
      userId: task.assigneeId ?? undefined,
      action: ALERT_SENT,
      entityType: "ComplianceTask",
      entityId: task.id,
      metadata: {
        reminderType: "deadline-reminder",
        recipientCount: recipients.length,
        dueDate: task.dueDate?.toISOString() ?? null
      }
    });
  }

  return {
    tasksProcessed: tasks.length,
    emailsSent,
    notificationsCreated
  };
}
