import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { getDashboardStats } from "@/lib/db/queries";

export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const stats = await getDashboardStats(session.user.organizationId);

  return NextResponse.json(stats);
}
