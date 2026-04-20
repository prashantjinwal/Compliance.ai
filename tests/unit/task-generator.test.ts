import { TaskPriority, TaskStatus } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  riskFindUniqueMock,
  userFindManyMock,
  notificationCreateManyMock,
  deleteManyMock,
  complianceTaskCreateMock,
  transactionMock,
  logActionMock
} = vi.hoisted(() => ({
  riskFindUniqueMock: vi.fn(),
  userFindManyMock: vi.fn(),
  notificationCreateManyMock: vi.fn(),
  deleteManyMock: vi.fn(),
  complianceTaskCreateMock: vi.fn(),
  transactionMock: vi.fn(),
  logActionMock: vi.fn()
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    riskItem: {
      findUnique: riskFindUniqueMock
    },
    user: {
      findMany: userFindManyMock
    },
    notification: {
      createMany: notificationCreateManyMock
    },
    complianceTask: {
      deleteMany: deleteManyMock
    },
    $transaction: transactionMock
  }
}));

vi.mock("@/lib/audit/logger", () => ({
  logAction: logActionMock
}));

import {
  generateTasksFromRisk,
  regenerateTasksForRisk,
  suggestTaskAssignee
} from "@/lib/ai/task-generator";

function createRisk(overrides?: Record<string, unknown>) {
  return {
    id: "risk-1",
    organizationId: "org-1",
    score: 7.8,
    title: "GDPR compliance uplift",
    impactSummary: "The org must upgrade privacy operations.",
    deadline: new Date("2026-05-30T00:00:00.000Z"),
    aiAnalysis: {
      action_steps: [
        {
          title: "Map personal data",
          description: "Identify all personal data flows.",
          owner_role: "Compliance Officer",
          estimated_days: 5,
          priority: "HIGH"
        },
        {
          title: "Revise privacy notices",
          description: "Update customer-facing disclosures.",
          owner_role: "Legal Counsel",
          estimated_days: 7,
          priority: "MEDIUM"
        },
        {
          title: "Train support team",
          description: "Roll out internal obligations training.",
          owner_role: "Operations",
          estimated_days: 3,
          priority: "LOW"
        }
      ]
    },
    organization: {
      name: "Acme Compliance"
    },
    regulation: {
      title: "GDPR"
    },
    tasks: [],
    ...overrides
  };
}

describe("generateTasksFromRisk", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-19T00:00:00.000Z"));
    vi.clearAllMocks();

    transactionMock.mockImplementation(async (callback: (tx: { complianceTask: { create: typeof complianceTaskCreateMock } }) => Promise<unknown>) =>
      callback({
        complianceTask: {
          create: complianceTaskCreateMock
        }
      })
    );
    complianceTaskCreateMock.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: `${String(data.title).toLowerCase().replace(/\s+/g, "-")}-id`,
      ...data,
      createdAt: new Date("2026-04-19T00:00:00.000Z"),
      updatedAt: new Date("2026-04-19T00:00:00.000Z")
    }));
    userFindManyMock.mockResolvedValue([]);
    notificationCreateManyMock.mockResolvedValue({ count: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns no tasks for risks scored below 4", async () => {
    riskFindUniqueMock.mockResolvedValue(createRisk({ score: 3.8 }));

    const tasks = await generateTasksFromRisk("risk-1");

    expect(tasks).toEqual([]);
    expect(transactionMock).not.toHaveBeenCalled();
    expect(logActionMock).not.toHaveBeenCalled();
  });

  it("creates tasks for every action step when the risk score is 7 or above", async () => {
    riskFindUniqueMock.mockResolvedValue(createRisk());

    const tasks = await generateTasksFromRisk("risk-1");

    expect(tasks).toHaveLength(3);
    expect(tasks.map((task) => task.title)).toEqual([
      "Map personal data",
      "Revise privacy notices",
      "Train support team"
    ]);
    expect(
      logActionMock.mock.calls.filter(
        ([payload]) => (payload as { action: string }).action === "TASK_CREATED"
      )
    ).toHaveLength(3);
    expect(
      logActionMock.mock.calls.some(
        ([payload]) => (payload as { action: string }).action === "TASKS_AUTO_GENERATED"
      )
    ).toBe(true);
  });

  it("spreads generated due dates across the available deadline window", async () => {
    riskFindUniqueMock.mockResolvedValue(createRisk());

    const tasks = await generateTasksFromRisk("risk-1");
    const dueDates = tasks.map((task) => task.dueDate?.toISOString());

    expect(new Set(dueDates).size).toBeGreaterThan(1);
    expect(tasks[1]?.dueDate?.getTime()).toBeLessThan(tasks[0]?.dueDate?.getTime() ?? 0);
    expect(tasks[2]?.dueDate?.getTime()).toBeLessThan(tasks[1]?.dueDate?.getTime() ?? 0);
  });

  it("marks all tasks as urgent when the risk deadline is within 14 days", async () => {
    riskFindUniqueMock.mockResolvedValue(
      createRisk({
        deadline: new Date("2026-04-28T00:00:00.000Z")
      })
    );

    const tasks = await generateTasksFromRisk("risk-1");

    expect(tasks).not.toHaveLength(0);
    expect(tasks.every((task) => task.priority === TaskPriority.URGENT)).toBe(true);
    expect(tasks.every((task) => task.status === TaskStatus.TODO)).toBe(true);
  });

  it("returns existing auto-generated tasks instead of duplicating them", async () => {
    riskFindUniqueMock.mockResolvedValue(
      createRisk({
        tasks: [
          {
            id: "existing-task",
            autoGenerated: true,
            title: "Existing task"
          }
        ]
      })
    );

    const tasks = await generateTasksFromRisk("risk-1");

    expect(tasks).toEqual([
      {
        id: "existing-task",
        autoGenerated: true,
        title: "Existing task"
      }
    ]);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("limits medium-risk task generation to two tasks and falls back when no AI action steps exist", async () => {
    riskFindUniqueMock.mockResolvedValue(
      createRisk({
        score: 5.6,
        aiAnalysis: {}
      })
    );

    const tasks = await generateTasksFromRisk("risk-1");

    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.title).toContain("Review GDPR compliance uplift");
    expect(tasks[1]?.title).toContain("Document remediation plan");
  });

  it("notifies admins when generated tasks are created", async () => {
    riskFindUniqueMock.mockResolvedValue(createRisk());
    userFindManyMock.mockResolvedValue([
      {
        id: "admin-1"
      }
    ]);

    await generateTasksFromRisk("risk-1");

    expect(notificationCreateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            organizationId: "org-1",
            userId: "admin-1"
          })
        ]
      })
    );
  });
});

describe("task assignment helpers", () => {
  it("maps owner roles to the best matching org user", () => {
    const result = suggestTaskAssignee(
      {
        actionSteps: {
          owner_role: "Legal Counsel"
        }
      } as never,
      [
        {
          id: "user-1",
          role: "LEGAL_REVIEWER"
        },
        {
          id: "user-2",
          role: "COMPLIANCE_OFFICER"
        }
      ] as never
    );

    expect(result).toEqual(
      expect.objectContaining({
        id: "user-1"
      })
    );
  });

  it("returns null when no assignee matches the requested owner role", () => {
    const result = suggestTaskAssignee(
      {
        actionSteps: {
          owner_role: "Customer Support"
        }
      } as never,
      [
        {
          id: "user-1",
          role: "VIEWER"
        }
      ] as never
    );

    expect(result).toBeNull();
  });
});

describe("regenerateTasksForRisk", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-19T00:00:00.000Z"));
    vi.clearAllMocks();

    transactionMock.mockImplementation(async (callback: (tx: { complianceTask: { create: typeof complianceTaskCreateMock } }) => Promise<unknown>) =>
      callback({
        complianceTask: {
          create: complianceTaskCreateMock
        }
      })
    );
    complianceTaskCreateMock.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: `${String(data.title).toLowerCase().replace(/\s+/g, "-")}-id`,
      ...data
    }));
    userFindManyMock.mockResolvedValue([]);
    notificationCreateManyMock.mockResolvedValue({ count: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("deletes existing auto-generated TODO tasks and regenerates replacements", async () => {
    riskFindUniqueMock
      .mockResolvedValueOnce({
        id: "risk-1",
        organizationId: "org-1"
      })
      .mockResolvedValueOnce(createRisk());
    deleteManyMock.mockResolvedValue({ count: 2 });

    const tasks = await regenerateTasksForRisk("risk-1");

    expect(deleteManyMock).toHaveBeenCalledWith({
      where: {
        riskItemId: "risk-1",
        autoGenerated: true,
        status: "TODO"
      }
    });
    expect(tasks).toHaveLength(3);
  });
});
