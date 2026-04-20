import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { listTaskQueue } from "@/lib/db/queries";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const rawLimit = Number.parseInt(searchParams.get("limit") ?? "8", 10);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 8;
  const taskQueue = await listTaskQueue(session.user.organizationId, limit);

  return NextResponse.json(taskQueue);
}
