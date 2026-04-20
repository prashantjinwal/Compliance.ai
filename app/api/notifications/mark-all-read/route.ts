import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { NOTIFICATIONS_MARKED_READ } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";

export async function POST() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const result = await prisma.notification.updateMany({
    where: {
      organizationId: session.user.organizationId,
      userId: session.user.id,
      isRead: false
    },
    data: {
      isRead: true
    }
  });

  await logAction({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    action: NOTIFICATIONS_MARKED_READ,
    entityType: "Notification",
    entityId: session.user.id,
    metadata: {
      count: result.count
    }
  });

  return NextResponse.json({
    success: true
  });
}
