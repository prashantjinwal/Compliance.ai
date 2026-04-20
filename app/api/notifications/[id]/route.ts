import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { NOTIFICATION_READ } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";

type RouteContext = {
  params: {
    id: string;
  };
};

export async function PATCH(_request: Request, { params }: RouteContext) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const notification = await prisma.notification.findFirst({
    where: {
      id: params.id,
      organizationId: session.user.organizationId,
      userId: session.user.id
    }
  });

  if (!notification) {
    return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  }

  const updated = await prisma.notification.update({
    where: {
      id: notification.id
    },
    data: {
      isRead: true
    }
  });

  await logAction({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    action: NOTIFICATION_READ,
    entityType: "Notification",
    entityId: updated.id,
    before: {
      isRead: notification.isRead
    },
    after: {
      isRead: updated.isRead
    }
  });

  return NextResponse.json({
    success: true,
    notification: updated
  });
}
