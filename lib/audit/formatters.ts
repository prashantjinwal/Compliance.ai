type AuditRecordLike = {
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : null;
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) {
    return "empty";
  }

  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  if (typeof value === "string") {
    return value.replaceAll("_", " ").toLowerCase();
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  return String(value);
}

export function humanizeActionCode(action: string) {
  switch (action) {
    case "RISK_CREATED":
      return "Risk created";
    case "RISK_STATUS_CHANGED":
      return "Risk status changed";
    case "RISK_SCORE_UPDATED":
      return "Risk score updated";
    case "TASK_CREATED":
      return "Task created";
    case "TASK_STATUS_CHANGED":
      return "Task status changed";
    case "TASK_ASSIGNED":
      return "Task assigned";
    case "TASK_COMPLETED":
      return "Task completed";
    case "REGULATION_FETCHED":
      return "Regulations fetched";
    case "REGULATION_ANALYZED":
      return "Regulation analyzed";
    case "REGULATION_UPDATED":
      return "Regulation updated";
    case "USER_INVITED":
      return "User invited";
    case "USER_ROLE_CHANGED":
      return "User role changed";
    case "USER_REMOVED":
      return "User removed";
    case "ALERT_RULE_CREATED":
      return "Alert rule created";
    case "ALERT_SENT":
      return "Alert sent";
    case "TASKS_AUTO_GENERATED":
      return "Tasks auto-generated";
    case "CHAT_QUERY_MADE":
      return "Chat query made";
    case "SCRAPER_SOURCE_ERROR":
      return "Scraper source error";
    case "SCRAPER_ALL_SOURCES_FAILED":
      return "Scraper failed";
    case "SCRAPER_RUN_COMPLETED":
      return "Scraper run completed";
    case "WEEKLY_DIGEST_FAILED":
      return "Weekly digest failed";
    case "WEEKLY_DIGEST_SENT":
      return "Weekly digest sent";
    case "CHAT_STREAM_FAILED":
      return "Chat stream failed";
    case "NOTIFICATION_READ":
      return "Notification marked read";
    case "NOTIFICATIONS_MARKED_READ":
      return "Notifications marked read";
    default:
      return action
        .split("_")
        .map((segment) => segment.charAt(0) + segment.slice(1).toLowerCase())
        .join(" ");
  }
}

export function formatAuditEntity(record: AuditRecordLike) {
  const before = asRecord(record.before);
  const after = asRecord(record.after);
  const metadata = asRecord(record.metadata);

  return (
    stringValue(after?.title) ??
    stringValue(after?.name) ??
    stringValue(after?.email) ??
    stringValue(before?.title) ??
    stringValue(before?.name) ??
    stringValue(before?.email) ??
    stringValue(metadata?.source) ??
    `${record.entityType ?? "Entity"} ${record.entityId?.slice(0, 8) ?? ""}`.trim()
  );
}

export function formatAuditAction(record: AuditRecordLike) {
  const before = asRecord(record.before);
  const after = asRecord(record.after);
  const metadata = asRecord(record.metadata);

  switch (record.action) {
    case "TASK_STATUS_CHANGED":
      return `Changed task status from ${formatValue(before?.status)} to ${formatValue(after?.status)}`;
    case "RISK_STATUS_CHANGED":
      return `Changed risk status from ${formatValue(before?.status)} to ${formatValue(after?.status)}`;
    case "RISK_SCORE_UPDATED":
      return `Risk score updated from ${formatValue(before?.score)} to ${formatValue(after?.score)}`;
    case "TASK_CREATED":
      return `Created task ${stringValue(after?.title) ?? "for compliance follow-up"}`;
    case "TASK_ASSIGNED":
      return `Assigned task to ${stringValue(after?.assigneeName) ?? stringValue(after?.assigneeId) ?? "a teammate"}`;
    case "TASK_COMPLETED":
      return `Marked task ${stringValue(after?.title) ?? ""} complete`.trim();
    case "RISK_CREATED":
      return `Created risk ${stringValue(after?.title) ?? "item"} with severity ${formatValue(after?.severity)}`;
    case "REGULATION_FETCHED":
      return `Fetched regulations from ${stringValue(metadata?.source) ?? "external sources"}`;
    case "REGULATION_ANALYZED":
      return `Analyzed regulation and generated a risk assessment`;
    case "REGULATION_UPDATED":
      return `Updated regulation ${stringValue(after?.title) ?? stringValue(metadata?.externalId) ?? ""}`.trim();
    case "USER_INVITED":
      return `Invited ${stringValue(after?.email) ?? "a new user"} as ${formatValue(after?.role)}`;
    case "USER_ROLE_CHANGED":
      return `Changed user role from ${formatValue(before?.role)} to ${formatValue(after?.role)}`;
    case "USER_REMOVED":
      return `Removed ${stringValue(before?.email) ?? "a user"} from the organization`;
    case "ALERT_RULE_CREATED":
      return `Created alert rule ${stringValue(after?.name) ?? ""}`.trim();
    case "ALERT_SENT":
      return `Sent ${formatValue(metadata?.channelCount)} alert notifications for this risk`;
    case "TASKS_AUTO_GENERATED":
      return `Auto-generated ${formatValue(metadata?.taskCount)} remediation tasks`;
    case "CHAT_QUERY_MADE":
      return `Asked the compliance assistant a question`;
    case "SCRAPER_SOURCE_ERROR":
      return stringValue(metadata?.error) ?? "A scraper source failed";
    case "SCRAPER_ALL_SOURCES_FAILED":
      return `All sources failed ${formatValue(metadata?.failureCount)} times in a row`;
    case "SCRAPER_RUN_COMPLETED":
      return `Completed ingestion run with ${formatValue(metadata?.fetched)} fetched items`;
    case "WEEKLY_DIGEST_FAILED":
      return `Weekly digest delivery failed`;
    case "WEEKLY_DIGEST_SENT":
      return `Weekly digest sent to ${formatValue(metadata?.recipients)} recipients`;
    case "CHAT_STREAM_FAILED":
      return `Chat response streaming failed`;
    case "NOTIFICATION_READ":
      return `Marked notification as read`;
    case "NOTIFICATIONS_MARKED_READ":
      return `Marked ${formatValue(metadata?.count)} notifications as read`;
    default:
      return humanizeActionCode(record.action);
  }
}
