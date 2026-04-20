import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Adapter } from "next-auth/adapters";
import type { Session } from "next-auth";
import type { Provider } from "next-auth/providers";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  Industry,
  OrganizationPlan,
  OrganizationSize,
  UserRole
} from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/utils/env";

const E2E_SESSION_COOKIE = "complianceiq-e2e-session";

type E2ESessionUser = {
  id: string;
  userId?: string;
  organizationId: string;
  role: UserRole;
  name: string;
  email: string;
  avatarUrl?: string | null;
  image?: string | null;
};

function isE2EAuthBypassEnabled() {
  return process.env.E2E_AUTH_BYPASS === "true";
}

function decodeE2ESession(cookieValue: string | undefined | null): Session | null {
  if (!isE2EAuthBypassEnabled() || !cookieValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(cookieValue, "base64url").toString("utf8")
    ) as {
      user: E2ESessionUser;
      expires?: string;
    };

    return {
      user: {
        id: parsed.user.id,
        userId: parsed.user.userId ?? parsed.user.id,
        organizationId: parsed.user.organizationId,
        role: parsed.user.role,
        name: parsed.user.name,
        email: parsed.user.email,
        avatarUrl: parsed.user.avatarUrl ?? null,
        image: parsed.user.image ?? parsed.user.avatarUrl ?? null
      },
      expires:
        parsed.expires ??
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    };
  } catch (error) {
    console.warn("Failed to decode E2E auth session cookie", { error });
    return null;
  }
}

function getCookieValueFromHeader(cookieHeader: string | null, name: string) {
  if (!cookieHeader) {
    return null;
  }

  const segments = cookieHeader.split(";").map((segment) => segment.trim());
  const match = segments.find((segment) => segment.startsWith(`${name}=`));

  return match ? match.slice(name.length + 1) : null;
}

export function getE2ESessionFromRequest(
  request:
    | Request
    | {
        headers: Headers;
      }
) {
  const cookieValue = getCookieValueFromHeader(
    request.headers.get("cookie"),
    E2E_SESSION_COOKIE
  );

  return decodeE2ESession(cookieValue);
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function deriveOrganizationFromEmail(email: string) {
  const [, domainPart = "workspace.local"] = normalizeEmail(email).split("@");
  const domain = domainPart.split(".")[0] || "workspace";
  const title = domain
    .split(/[-_]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

  return {
    slug: slugify(domain),
    name: title || "Compliance Workspace"
  };
}

function fallbackName(email: string) {
  const [localPart = "Compliance User"] = normalizeEmail(email).split("@");
  return localPart
    .split(/[._-]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ") || "Compliance User";
}

async function ensureOrganizationForEmail(email: string) {
  const normalizedEmail = normalizeEmail(email);
  const derived = deriveOrganizationFromEmail(normalizedEmail);
  const existingOrganization = await prisma.organization.findUnique({
    where: {
      slug: derived.slug
    },
    select: {
      id: true,
      name: true,
      slug: true
    }
  });

  if (existingOrganization) {
    const userCount = await prisma.user.count({
      where: {
        organizationId: existingOrganization.id
      }
    });

    return {
      organizationId: existingOrganization.id,
      isFirstUser: userCount === 0
    };
  }

  const organization = await prisma.organization.create({
    data: {
      name: derived.name,
      slug: derived.slug,
      industry: Industry.OTHER,
      size: OrganizationSize.SMB,
      country: "US",
      timezone: "UTC",
      plan: OrganizationPlan.FREE
    },
    select: {
      id: true
    }
  });

  return {
    organizationId: organization.id,
    isFirstUser: true
  };
}

function createAdapter(): Adapter {
  const adapter = PrismaAdapter(prisma);

  return {
    ...adapter,
    async createUser(data) {
      if (!data.email) {
        throw new Error("Email is required to create a user.");
      }

      const normalizedEmail = normalizeEmail(data.email);
      const existingUser = await prisma.user.findUnique({
        where: {
          email: normalizedEmail
        }
      });

      if (existingUser) {
        return existingUser;
      }

      const { organizationId, isFirstUser } = await ensureOrganizationForEmail(normalizedEmail);

      return prisma.user.create({
        data: {
          email: normalizedEmail,
          name: data.name?.trim() || fallbackName(normalizedEmail),
          image: data.image ?? null,
          avatarUrl: data.image ?? null,
          emailVerified: data.emailVerified ?? null,
          organizationId,
          role: isFirstUser ? UserRole.ADMIN : UserRole.VIEWER
        }
      });
    },
    async updateUser(data) {
      if (!data.id) {
        throw new Error("User id is required to update a user.");
      }

      const existingUser = await prisma.user.findUnique({
        where: {
          id: data.id
        }
      });

      if (!existingUser) {
        throw new Error("User not found.");
      }

      return prisma.user.update({
        where: {
          id: data.id
        },
        data: {
          email: data.email ? normalizeEmail(data.email) : undefined,
          name: data.name?.trim() || existingUser.name,
          image: data.image ?? existingUser.image,
          avatarUrl: data.image ?? existingUser.avatarUrl,
          emailVerified: data.emailVerified ?? existingUser.emailVerified
        }
      });
    }
  };
}

const providers: Provider[] = [];

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    Google({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET
    })
  );
}

if (env.RESEND_API_KEY) {
  providers.push(
    Resend({
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM
    })
  );
}

const {
  handlers: rawHandlers,
  auth: rawAuth,
  signIn,
  signOut
} = NextAuth({
  adapter: createAdapter(),
  trustHost: true,
  secret: env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt"
  },
  pages: {
    signIn: "/login"
  },
  providers,
  callbacks: {
    async signIn({ user, email }) {
      const emailAddress = user.email;

      if (!emailAddress) {
        return false;
      }

      const normalizedEmail = normalizeEmail(emailAddress);
      const existingUser = await prisma.user.findUnique({
        where: {
          email: normalizedEmail
        },
        select: {
          id: true,
          organizationId: true
        }
      });

      if (existingUser?.organizationId) {
        return true;
      }

      const { organizationId, isFirstUser } = await ensureOrganizationForEmail(normalizedEmail);

      if (existingUser) {
        await prisma.user.update({
          where: {
            id: existingUser.id
          },
          data: {
            organizationId,
            role: isFirstUser ? UserRole.ADMIN : undefined
          }
        });
      }

      return true;
    },
    async jwt({ token, user, trigger }) {
      if (user?.id) {
        const dbUser = await prisma.user.findUnique({
          where: {
            id: user.id
          },
          select: {
            id: true,
            role: true,
            organizationId: true,
            name: true,
            email: true,
            avatarUrl: true
          }
        });

        if (dbUser) {
          token.sub = dbUser.id;
          token.organizationId = dbUser.organizationId;
          token.role = dbUser.role;
          token.name = dbUser.name;
          token.email = dbUser.email;
          token.picture = dbUser.avatarUrl ?? user.image ?? null;

          if (trigger === "signIn" || trigger === "signUp") {
            await prisma.user.update({
              where: {
                id: dbUser.id
              },
              data: {
                lastLoginAt: new Date(),
                image: user.image ?? undefined,
                avatarUrl: user.image ?? undefined,
                name: user.name?.trim() || dbUser.name
              }
            });
          }
        }
      } else if (token.sub && (!token.organizationId || !token.role)) {
        const dbUser = await prisma.user.findUnique({
          where: {
            id: token.sub
          },
          select: {
            id: true,
            role: true,
            organizationId: true,
            name: true,
            email: true,
            avatarUrl: true
          }
        });

        if (dbUser) {
          token.organizationId = dbUser.organizationId;
          token.role = dbUser.role;
          token.name = dbUser.name;
          token.email = dbUser.email;
          token.picture = dbUser.avatarUrl;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.userId = token.sub ?? "";
        session.user.organizationId =
          typeof token.organizationId === "string" ? token.organizationId : null;
        session.user.role =
          typeof token.role === "string" ? (token.role as UserRole) : "VIEWER";
        session.user.avatarUrl =
          typeof token.picture === "string" ? token.picture : null;
        session.user.name = token.name ?? session.user.name;
        session.user.email = token.email ?? session.user.email;
        session.user.image =
          typeof token.picture === "string" ? token.picture : session.user.image;
      }

      return session;
    }
  }
});

export const handlers = {
  GET: async (request: Request) => {
    if (!isE2EAuthBypassEnabled()) {
      return rawHandlers.GET(request as never);
    }

    const pathname = new URL(request.url).pathname;

    if (pathname.endsWith("/session")) {
      return NextResponse.json(getE2ESessionFromRequest(request));
    }

    if (pathname.endsWith("/csrf")) {
      return NextResponse.json({ csrfToken: "complianceiq-e2e-csrf-token" });
    }

    return rawHandlers.GET(request as never);
  },
  POST: async (request: Request) => {
    if (!isE2EAuthBypassEnabled()) {
      return rawHandlers.POST(request as never);
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.endsWith("/signin/resend")) {
      return NextResponse.json({
        ok: true,
        status: 200,
        error: null,
        url: null
      });
    }

    if (pathname.endsWith("/signout")) {
      const formData = await request.formData().catch(() => null);
      const callbackUrl =
        (typeof formData?.get("callbackUrl") === "string" &&
          (formData?.get("callbackUrl") as string)) ||
        url.searchParams.get("callbackUrl") ||
        "/login";

      const response = NextResponse.json({ url: callbackUrl });
      response.cookies.set(E2E_SESSION_COOKIE, "", {
        path: "/",
        expires: new Date(0)
      });

      return response;
    }

    return rawHandlers.POST(request as never);
  }
};

export async function auth(): Promise<Session | null> {
  if (isE2EAuthBypassEnabled()) {
    const cookieStore = await cookies();
    const e2eSession = decodeE2ESession(
      cookieStore.get(E2E_SESSION_COOKIE)?.value
    );

    if (e2eSession) {
      return e2eSession;
    }
  }

  return rawAuth();
}

export const middlewareAuth = rawAuth;
export { signIn, signOut };
