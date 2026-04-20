import { UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { USER_INVITED, USER_REMOVED, USER_ROLE_CHANGED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { sendInviteEmail, createMagicLink } from "@/lib/auth/invitations";
import { can } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db/prisma";

const inviteSchema = z.object({
  email: z.string().email(),
  name: z.string().trim().min(1).optional(),
  role: z.nativeEnum(UserRole).optional()
});

const updateRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.nativeEnum(UserRole)
});

const deleteUserSchema = z.object({
  userId: z.string().min(1)
});

function fallbackName(email: string) {
  const [local = "Compliance User"] = email.split("@");
  const segments = local
    .split(/[._-]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1));

  return segments.join(" ") || "Compliance User";
}

export async function GET() {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const [organization, users] = await Promise.all([
    prisma.organization.findUnique({
      where: {
        id: session.user.organizationId
      },
      select: {
        id: true,
        name: true,
        plan: true
      }
    }),
    prisma.user.findMany({
      where: {
        organizationId: session.user.organizationId
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
        image: true,
        emailVerified: true,
        lastLoginAt: true,
        createdAt: true
      }
    })
  ]);

  return NextResponse.json({
    organization,
    users,
    currentUserId: session.user.id,
    capabilities: {
      canInvite: can(session, "users:invite"),
      canChangeRole: can(session, "users:change-role"),
      canRemove: can(session, "users:remove")
    }
  });
}

export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  if (!can(session, "users:invite")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = inviteSchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid invite payload" }, { status: 400 });
  }

  const email = parsedBody.data.email.trim().toLowerCase();
  const requestedRole = parsedBody.data.role ?? UserRole.VIEWER;

  const [organization, existingUser] = await Promise.all([
    prisma.organization.findUnique({
      where: {
        id: session.user.organizationId
      },
      select: {
        id: true,
        name: true
      }
    }),
    prisma.user.findUnique({
      where: {
        email
      }
    })
  ]);

  if (!organization) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  if (existingUser && existingUser.organizationId !== organization.id) {
    return NextResponse.json(
      { error: "That user already belongs to another organization." },
      { status: 409 }
    );
  }

  const user = existingUser
    ? await prisma.user.update({
        where: {
          id: existingUser.id
        },
        data: {
          organizationId: organization.id,
          role: requestedRole,
          name: existingUser.name || parsedBody.data.name || fallbackName(email)
        }
      })
    : await prisma.user.create({
        data: {
          email,
          name: parsedBody.data.name || fallbackName(email),
          organizationId: organization.id,
          role: requestedRole
        }
      });

  const { url } = await createMagicLink({
    email,
    callbackUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/dashboard`
  });

  await sendInviteEmail({
    email,
    inviteUrl: url,
    inviterName: session.user.name ?? session.user.email ?? "A ComplianceIQ admin",
    organizationName: organization.name
  });

  await logAction({
    organizationId: organization.id,
    userId: session.user.id,
    action: USER_INVITED,
    entityType: "User",
    entityId: user.id,
    after: {
      email: user.email,
      role: user.role
    }
  });

  return NextResponse.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  });
}

export async function PATCH(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  if (!can(session, "users:change-role")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = updateRoleSchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid role payload" }, { status: 400 });
  }

  const member = await prisma.user.findFirst({
    where: {
      id: parsedBody.data.userId,
      organizationId: session.user.organizationId
    }
  });

  if (!member) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const updatedUser = await prisma.user.update({
    where: {
      id: member.id
    },
    data: {
      role: parsedBody.data.role
    }
  });

  await logAction({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    action: USER_ROLE_CHANGED,
    entityType: "User",
    entityId: member.id,
    before: {
      role: member.role
    },
    after: {
      role: updatedUser.role
    }
  });

  return NextResponse.json({
    success: true,
    user: {
      id: updatedUser.id,
      role: updatedUser.role
    }
  });
}

export async function DELETE(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  if (!can(session, "users:remove")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsedBody = deleteUserSchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid delete payload" }, { status: 400 });
  }

  if (parsedBody.data.userId === session.user.id) {
    return NextResponse.json(
      { error: "You cannot remove your own account." },
      { status: 400 }
    );
  }

  const member = await prisma.user.findFirst({
    where: {
      id: parsedBody.data.userId,
      organizationId: session.user.organizationId
    }
  });

  if (!member) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await prisma.user.delete({
    where: {
      id: member.id
    }
  });

  await logAction({
    organizationId: session.user.organizationId,
    userId: session.user.id,
    action: USER_REMOVED,
    entityType: "User",
    entityId: member.id,
    before: {
      email: member.email,
      role: member.role
    }
  });

  return NextResponse.json({
    success: true
  });
}
