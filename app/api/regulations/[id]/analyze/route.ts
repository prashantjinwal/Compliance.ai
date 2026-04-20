import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { analyzeRegulation } from "@/lib/ai/analyzer";
import { withPermission } from "@/lib/auth/permissions";
import { generateTasksFromRisk } from "@/lib/ai/task-generator";
import { prisma } from "@/lib/db/prisma";

type RouteContext = {
  params: {
    id: string;
  };
};

export const POST = withPermission("regulations:analyze", async (
  _request: Request,
  session,
  { params }: RouteContext
) => {
  if (!session.user.organizationId) {
    return NextResponse.json(
      { error: "User is not associated with an organization" },
      { status: 400 }
    );
  }

  const regulation = await prisma.regulation.findFirst({
    where: {
      id: params.id,
      OR: [
        { organizationId: null },
        { organizationId: session.user.organizationId }
      ]
    },
    select: { id: true }
  });

  if (!regulation) {
    return NextResponse.json({ error: "Regulation not found" }, { status: 404 });
  }

  const riskItem = await analyzeRegulation({
    regulationId: regulation.id,
    organizationId: session.user.organizationId
  });

  if (!riskItem || typeof riskItem.id !== "string") {
    return NextResponse.json(
      { error: "Risk analysis could not be completed" },
      { status: 500 }
    );
  }

  const tasks = await generateTasksFromRisk(riskItem.id);

  await prisma.notification.createMany({
    data: [
      {
        organizationId: session.user.organizationId,
        userId: session.user.id,
        title: "Regulation analyzed",
        body: `${tasks.length} tasks were generated from the latest analysis.`,
        type: "REG_UPDATE",
        data: {
          regulationId: regulation.id,
          riskItemId: riskItem.id,
          taskCount: tasks.length,
          href: `/regulations?regulationId=${regulation.id}`
        } satisfies Prisma.InputJsonValue
      }
    ]
  });

  return NextResponse.json({
    riskItem,
    tasks
  });
});
