import { TaskStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { updateComplianceTaskStatus } from "@/lib/db/queries";

const statusSchema = z.object({
  status: z.nativeEnum(TaskStatus)
});

type RouteContext = {
  params: {
    id: string;
  };
};

export async function PATCH(request: Request, { params }: RouteContext) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const parsedBody = statusSchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid task status payload" }, { status: 400 });
  }

  const updatedTask = await updateComplianceTaskStatus({
    taskId: params.id,
    organizationId: session.user.organizationId,
    status: parsedBody.data.status,
    userId: session.user.id
  });

  if (!updatedTask) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  return NextResponse.json({
    taskId: updatedTask.id,
    status: updatedTask.status
  });
}
