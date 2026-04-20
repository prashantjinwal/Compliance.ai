import { type DefaultSession } from "next-auth";
import { type UserRole } from "@prisma/client";
import { type DefaultJWT } from "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      userId: string;
      role: UserRole;
      organizationId: string | null;
      avatarUrl: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    organizationId?: string | null;
    role?: UserRole;
  }
}
