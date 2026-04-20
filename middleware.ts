import { NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis/cloudflare";

import { getE2ESessionFromRequest, middlewareAuth } from "@/auth";

const cronSecret = process.env.CRON_SECRET;
const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

const redis =
  upstashUrl && upstashToken
    ? new Redis({
        url: upstashUrl,
        token: upstashToken
      })
    : null;

const chatRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, "1 m"),
      analytics: true,
      prefix: "ratelimit:chat"
    })
  : null;

const regulationAnalyzeRateLimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, "1 h"),
      analytics: true,
      prefix: "ratelimit:regulation-analyze"
    })
  : null;

function isProtectedRoute(pathname: string) {
  const isApiRoute = pathname.startsWith("/api/");
  const isAuthApi = pathname.startsWith("/api/auth/");
  const isCronApi = pathname.startsWith("/api/cron/");

  return (
    pathname === "/chat" ||
    pathname === "/audit" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/risks/") ||
    pathname === "/risks" ||
    pathname.startsWith("/tasks/") ||
    pathname === "/tasks" ||
    pathname.startsWith("/regulations/") ||
    pathname === "/regulations" ||
    pathname.startsWith("/settings/") ||
    pathname === "/settings" ||
    (isApiRoute && !isAuthApi && !isCronApi)
  );
}

function buildRateLimitResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: "Rate limit exceeded" },
    {
      status: 429,
      headers: {
        "Retry-After": String(Math.max(1, retryAfterSeconds))
      }
    }
  );
}

function extractSessionIdentity(
  request: {
    auth?:
      | {
          user?: {
            id?: string | null;
            organizationId?: string | null;
          };
        }
      | null;
  },
  e2eSession: ReturnType<typeof getE2ESessionFromRequest>
) {
  const authUser = request.auth?.user;

  return {
    userId: authUser?.id ?? e2eSession?.user?.id ?? null,
    organizationId:
      authUser?.organizationId ?? e2eSession?.user?.organizationId ?? null
  };
}

export default middlewareAuth(async (request) => {
  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");
  const isAuthApi = pathname.startsWith("/api/auth/");
  const isCronApi = pathname.startsWith("/api/cron/");
  const e2eSession = getE2ESessionFromRequest(request);
  const protectedRoute = isProtectedRoute(pathname);

  if (isCronApi) {
    const requestCronSecret = request.headers.get("x-cron-secret");

    if (!cronSecret || requestCronSecret !== cronSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.next();
  }

  if (!protectedRoute || request.auth || e2eSession) {
    const { userId, organizationId } = extractSessionIdentity(request, e2eSession);

    if (pathname === "/api/chat" && chatRateLimit && userId) {
      const result = await chatRateLimit.limit(`chat:${userId}`);

      if (!result.success) {
        return buildRateLimitResponse(
          Math.ceil((result.reset - Date.now()) / 1000)
        );
      }
    }

    if (
      /^\/api\/regulations\/[^/]+\/analyze$/.test(pathname) &&
      regulationAnalyzeRateLimit &&
      organizationId
    ) {
      const result = await regulationAnalyzeRateLimit.limit(
        `regulation-analyze:${organizationId}`
      );

      if (!result.success) {
        return buildRateLimitResponse(
          Math.ceil((result.reset - Date.now()) / 1000)
        );
      }
    }

    return NextResponse.next();
  }

  if (isApiRoute && !isAuthApi) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.nextUrl.origin);
  loginUrl.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);

  return NextResponse.redirect(loginUrl);
});

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/risks/:path*",
    "/tasks/:path*",
    "/regulations/:path*",
    "/chat",
    "/audit",
    "/settings/:path*",
    "/api/:path*"
  ]
};
