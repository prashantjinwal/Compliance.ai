import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "next-auth";

import { auth } from "@/auth";

export const permissions = {
  ADMIN: [
    "org:manage",
    "users:invite",
    "users:remove",
    "users:change-role",
    "regulations:analyze",
    "risks:create",
    "risks:update",
    "risks:delete",
    "tasks:create",
    "tasks:assign",
    "tasks:delete",
    "alerts:manage",
    "audit:view",
    "settings:manage",
    "billing:manage"
  ],
  COMPLIANCE_OFFICER: [
    "regulations:analyze",
    "risks:create",
    "risks:update",
    "tasks:create",
    "tasks:assign",
    "tasks:update",
    "audit:view",
    "alerts:view"
  ],
  LEGAL_REVIEWER: [
    "risks:view",
    "risks:comment",
    "tasks:view",
    "tasks:update",
    "regulations:view",
    "audit:view"
  ],
  VIEWER: ["risks:view", "tasks:view", "regulations:view"]
} as const;

export type AppPermission = (typeof permissions)[keyof typeof permissions][number];
export type RouteHandler<TContext = unknown> = (
  request: Request,
  session: Session,
  context: TContext
) => Response | Promise<Response>;

function unauthorizedResponse(request: Request | NextRequest) {
  const url = "url" in request ? new URL(request.url) : null;

  if (url?.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", url?.origin ?? undefined);
  if (url) {
    loginUrl.searchParams.set("callbackUrl", `${url.pathname}${url.search}`);
  }
  return NextResponse.redirect(loginUrl);
}

function forbiddenResponse(request: Request | NextRequest) {
  const url = "url" in request ? new URL(request.url) : null;

  if (url?.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.redirect(new URL("/dashboard", url?.origin ?? undefined));
}

export function can(session: Session | null, permission: string): boolean {
  const role = session?.user?.role;

  if (!role) {
    return false;
  }

  if (role === "ADMIN") {
    return true;
  }

  const rolePermissions = permissions[role] as readonly string[];

  return rolePermissions.includes(permission);
}

export function requirePermission(permission: string) {
  return async function permissionMiddleware(request: NextRequest) {
    const session = await auth();

    if (!session?.user) {
      return unauthorizedResponse(request);
    }

    if (!can(session, permission)) {
      return forbiddenResponse(request);
    }

    return NextResponse.next();
  };
}

export function withPermission<TContext = unknown>(
  permission: string,
  handler: RouteHandler<TContext>
) {
  return async function permissionHandler(request: Request, context: TContext) {
    const session = await auth();

    if (!session?.user) {
      return unauthorizedResponse(request);
    }

    if (!can(session, permission)) {
      return forbiddenResponse(request);
    }

    return handler(request, session, context);
  };
}
