import { format } from "date-fns";
import { Resend } from "resend";
import type {
  ComplianceTask,
  Organization,
  Regulation,
  RiskItem
} from "@prisma/client";

import { env } from "@/lib/utils/env";

type JsonRecord = Record<string, unknown>;

export type WeeklyDigestStats = {
  newRegulations: number;
  newRisks: number;
  tasksCompleted: number;
  upcomingDeadlines: number;
};

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

function severityStyles(severity: string) {
  switch (severity) {
    case "CRITICAL":
      return {
        background: "#fee2e2",
        color: "#b91c1c"
      };
    case "HIGH":
      return {
        background: "#ffedd5",
        color: "#c2410c"
      };
    case "MEDIUM":
      return {
        background: "#fef3c7",
        color: "#b45309"
      };
    case "LOW":
      return {
        background: "#dcfce7",
        color: "#15803d"
      };
    default:
      return {
        background: "#e0f2fe",
        color: "#0369a1"
      };
  }
}

function extractRequirements(aiAnalysis: unknown) {
  if (!aiAnalysis || typeof aiAnalysis !== "object") {
    return [];
  }

  const json = aiAnalysis as JsonRecord;
  const requirements = json.key_requirements;

  return Array.isArray(requirements)
    ? requirements.filter((item): item is string => typeof item === "string")
    : [];
}

function baseTemplate(params: {
  title: string;
  preheader: string;
  body: string;
}) {
  return `
    <html>
      <body style="margin:0;background:#f8fafc;color:#0f172a;font-family:Arial,sans-serif;">
        <div style="display:none;max-height:0;overflow:hidden;">${params.preheader}</div>
        <div style="max-width:640px;margin:0 auto;padding:32px 20px;">
          <div style="background:white;border:1px solid #e2e8f0;border-radius:24px;padding:32px;">
            <p style="margin:0 0 12px;font-size:12px;letter-spacing:0.24em;text-transform:uppercase;color:#64748b;">
              ComplianceIQ
            </p>
            <h1 style="margin:0 0 20px;font-size:28px;line-height:1.2;">${params.title}</h1>
            ${params.body}
          </div>
        </div>
      </body>
    </html>
  `;
}

async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
}) {
  if (!resend) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  return resend.emails.send({
    from: env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html
  });
}

export async function sendRiskAlertEmail(params: {
  to: string;
  riskItem: RiskItem;
  organization: Organization;
  regulation: Regulation;
}) {
  const styles = severityStyles(params.riskItem.severity);
  const requirements = extractRequirements(params.riskItem.aiAnalysis).slice(0, 4);
  const riskUrl = `${env.NEXT_PUBLIC_APP_URL}/risks?riskId=${params.riskItem.id}`;
  const deadlineMarkup = params.riskItem.deadline
    ? `<p style="margin:12px 0 0;font-size:14px;color:#475569;"><strong>Deadline:</strong> ${format(params.riskItem.deadline, "MMM d, yyyy")}</p>`
    : "";
  const requirementsMarkup =
    requirements.length > 0
      ? `<ul style="padding-left:18px;color:#334155;">${requirements
          .map((requirement) => `<li style="margin-bottom:8px;">${requirement}</li>`)
          .join("")}</ul>`
      : `<p style="margin:0;color:#475569;">Review the regulation and confirm the exact compliance obligations for this organization.</p>`;

  const html = baseTemplate({
    title: `${params.riskItem.severity} risk detected`,
    preheader: params.regulation.title,
    body: `
      <div style="border:1px solid #e2e8f0;border-radius:20px;padding:20px;background:#ffffff;">
        <div style="display:inline-flex;padding:6px 12px;border-radius:9999px;background:${styles.background};color:${styles.color};font-size:12px;font-weight:700;text-transform:uppercase;">
          ${params.riskItem.severity}
        </div>
        <h2 style="margin:16px 0 8px;font-size:22px;">${params.regulation.title}</h2>
        <p style="margin:0;color:#475569;">${params.organization.name} has a new compliance exposure with score ${params.riskItem.score.toFixed(1)}.</p>
        <p style="margin:18px 0 0;color:#0f172a;line-height:1.6;">${params.riskItem.impactSummary}</p>
        <p style="margin:18px 0 0;font-size:14px;color:#475569;"><strong>Affected departments:</strong> ${params.riskItem.affectedDepartments.join(", ") || "Compliance"}</p>
        ${deadlineMarkup}
      </div>
      <div style="margin-top:24px;">
        <h3 style="margin:0 0 12px;font-size:16px;">Key requirements</h3>
        ${requirementsMarkup}
      </div>
      <div style="margin-top:28px;">
        <a href="${riskUrl}" style="display:inline-block;background:#0f172a;color:white;text-decoration:none;padding:12px 20px;border-radius:9999px;font-weight:600;">
          View risk in ComplianceIQ
        </a>
      </div>
    `
  });

  return sendEmail({
    to: params.to,
    subject: `[ComplianceIQ] ${params.riskItem.severity} risk detected: ${params.regulation.title}`,
    html
  });
}

export async function sendTaskDueReminderEmail(params: {
  to: string;
  task: ComplianceTask & {
    riskItem?: {
      title: string;
    } | null;
  };
  dueDate: Date;
}) {
  const taskUrl = `${env.NEXT_PUBLIC_APP_URL}/tasks?taskId=${params.task.id}`;

  const html = baseTemplate({
    title: "Task due soon",
    preheader: params.task.title,
    body: `
      <p style="margin:0;color:#475569;">A compliance task is approaching its due date.</p>
      <div style="margin-top:20px;border:1px solid #e2e8f0;border-radius:20px;padding:20px;background:white;">
        <h2 style="margin:0 0 8px;font-size:22px;">${params.task.title}</h2>
        <p style="margin:0;color:#334155;line-height:1.6;">${params.task.description}</p>
        <p style="margin:16px 0 0;font-size:14px;color:#475569;"><strong>Due:</strong> ${format(params.dueDate, "MMM d, yyyy")}</p>
        <p style="margin:8px 0 0;font-size:14px;color:#475569;"><strong>Compliance context:</strong> ${params.task.riskItem?.title ?? "Linked compliance risk"}</p>
      </div>
      <div style="margin-top:28px;">
        <a href="${taskUrl}" style="display:inline-block;background:#0f172a;color:white;text-decoration:none;padding:12px 20px;border-radius:9999px;font-weight:600;">
          Open task in ComplianceIQ
        </a>
      </div>
    `
  });

  return sendEmail({
    to: params.to,
    subject: `[ComplianceIQ] Task due soon: ${params.task.title}`,
    html
  });
}

export async function sendWeeklyDigestEmail(params: {
  to: string;
  organization: Organization;
  weekStats: WeeklyDigestStats;
}) {
  const dashboardUrl = `${env.NEXT_PUBLIC_APP_URL}/dashboard`;

  const metricCard = (label: string, value: number) => `
    <div style="border:1px solid #e2e8f0;border-radius:18px;padding:18px;background:#ffffff;">
      <p style="margin:0;color:#64748b;font-size:13px;">${label}</p>
      <p style="margin:8px 0 0;font-size:28px;font-weight:700;color:#0f172a;">${value}</p>
    </div>
  `;

  const html = baseTemplate({
    title: "Weekly compliance digest",
    preheader: params.organization.name,
    body: `
      <p style="margin:0;color:#475569;">Here is your weekly compliance snapshot for ${params.organization.name}.</p>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:24px;">
        ${metricCard("New regulations", params.weekStats.newRegulations)}
        ${metricCard("New risks", params.weekStats.newRisks)}
        ${metricCard("Tasks completed", params.weekStats.tasksCompleted)}
        ${metricCard("Upcoming deadlines", params.weekStats.upcomingDeadlines)}
      </div>
      <div style="margin-top:28px;">
        <a href="${dashboardUrl}" style="display:inline-block;background:#0f172a;color:white;text-decoration:none;padding:12px 20px;border-radius:9999px;font-weight:600;">
          Open ComplianceIQ
        </a>
      </div>
    `
  });

  return sendEmail({
    to: params.to,
    subject: "[ComplianceIQ] Weekly compliance digest",
    html
  });
}
