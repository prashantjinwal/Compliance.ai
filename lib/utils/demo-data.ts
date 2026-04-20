import {
  RegulationStatus,
  RiskSeverity,
  RiskStatus,
  TaskPriority,
  TaskStatus
} from "@prisma/client";

export const dashboardMetrics = [
  {
    title: "Monitored regulations",
    description: "Cross-jurisdiction source coverage",
    value: "146",
    delta: "+12%"
  },
  {
    title: "Open risks",
    description: "Items requiring active mitigation",
    value: "18",
    delta: "-8%"
  },
  {
    title: "Critical risks",
    description: "Executive attention required",
    value: "4",
    delta: "+1"
  },
  {
    title: "Tasks due this week",
    description: "Cross-functional action queue",
    value: "29",
    delta: "+6"
  }
];

export const riskRows = [
  {
    title: "Vendor due diligence evidence gap",
    category: "Third-party risk",
    severity: RiskSeverity.CRITICAL,
    status: RiskStatus.IN_PROGRESS,
    owner: "A. Patel",
    score: 0.92
  },
  {
    title: "GDPR retention schedule mismatch",
    category: "Privacy operations",
    severity: RiskSeverity.HIGH,
    status: RiskStatus.OPEN,
    owner: "L. Chen",
    score: 0.76
  },
  {
    title: "SEC books and records control drift",
    category: "Financial compliance",
    severity: RiskSeverity.HIGH,
    status: RiskStatus.OPEN,
    owner: "M. Rivera",
    score: 0.68
  }
];

export const taskRows = [
  {
    title: "Review high-risk vendor attestations",
    owner: "Procurement + Compliance",
    dueDate: "Apr 22",
    priority: TaskPriority.URGENT,
    status: TaskStatus.IN_PROGRESS
  },
  {
    title: "Update retention control narrative",
    owner: "Privacy team",
    dueDate: "Apr 24",
    priority: TaskPriority.HIGH,
    status: TaskStatus.TODO
  },
  {
    title: "Collect evidence for audit packet",
    owner: "Security operations",
    dueDate: "Apr 26",
    priority: TaskPriority.MEDIUM,
    status: TaskStatus.BLOCKED
  }
];

export const regulationRows = [
  {
    title: "GDPR Article 30 recordkeeping guidance",
    framework: "GDPR",
    jurisdiction: "EU",
    updatedAt: "Apr 18, 2026",
    status: RegulationStatus.ACTIVE
  },
  {
    title: "SEC Rule 17a-4 modernization note",
    framework: "SEC",
    jurisdiction: "United States",
    updatedAt: "Apr 17, 2026",
    status: RegulationStatus.AMENDED
  },
  {
    title: "DORA third-party resilience update",
    framework: "DORA",
    jurisdiction: "EU",
    updatedAt: "Apr 15, 2026",
    status: RegulationStatus.DRAFT
  }
];
