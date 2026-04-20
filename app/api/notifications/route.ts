import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const limit = Number.parseInt(searchParams.get("limit") ?? "10", 10);
  const unreadOnly = searchParams.get("unread") === "true";

  const where = {
    organizationId: session.user.organizationId,
    userId: session.user.id,
    ...(unreadOnly ? { isRead: false } : {})
  } as const;

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: {
        createdAt: "desc"
      },
      take: Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 50) : 10
    }),
    prisma.notification.count({
      where: {
        organizationId: session.user.organizationId,
        userId: session.user.id,
        isRead: false
      }
    })
  ]);

  return NextResponse.json({
    items,
    unreadCount
  });
}
