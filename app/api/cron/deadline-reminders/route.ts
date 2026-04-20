import { NextResponse } from "next/server";

import { sendDeadlineReminders } from "@/lib/jobs/alert-processor";
import { env } from "@/lib/utils/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = request.headers.get("x-cron-secret");

  if (!env.CRON_SECRET || cronSecret !== env.CRON_SECRET) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const stats = await sendDeadlineReminders();

    return NextResponse.json({
      success: true,
      stats
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown cron error"
      },
      { status: 500 }
    );
  }
}
