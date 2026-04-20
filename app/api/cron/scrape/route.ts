import { NextResponse } from "next/server";

import { runAll } from "@/lib/jobs/scraper";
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
    const stats = await runAll();

    return NextResponse.json({
      success: true,
      stats
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown cron error";

    return NextResponse.json(
      {
        success: false,
        error: message
      },
      { status: 500 }
    );
  }
}
