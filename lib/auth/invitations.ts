import { Resend } from "resend";

import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/utils/env";

function formatHost(url: string) {
  return new URL(url).host;
}

async function createHash(message: string) {
  const data = new TextEncoder().encode(message);
  const hash = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function randomString(size = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function inviteHtml(params: {
  inviteUrl: string;
  organizationName: string;
  inviterName: string;
}) {
  return `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a;">
      <h2 style="margin-bottom: 12px;">Join ${params.organizationName} on ComplianceIQ</h2>
      <p>${params.inviterName} invited you to collaborate in ComplianceIQ.</p>
      <p>Use the secure magic link below to sign in and access your workspace:</p>
      <p style="margin: 24px 0;">
        <a href="${params.inviteUrl}" style="background: #0f172a; color: white; padding: 12px 20px; border-radius: 9999px; text-decoration: none;">
          Open ComplianceIQ
        </a>
      </p>
      <p>If the button does not work, paste this URL into your browser:</p>
      <p style="word-break: break-all;">${params.inviteUrl}</p>
      <p>This link expires in 24 hours.</p>
    </div>
  `;
}

function inviteText(params: {
  inviteUrl: string;
  organizationName: string;
  inviterName: string;
}) {
  return `${params.inviterName} invited you to join ${params.organizationName} on ComplianceIQ.\n\nUse this magic link to sign in:\n${params.inviteUrl}\n\nThis link expires in 24 hours.`;
}

export async function createMagicLink(params: {
  email: string;
  callbackUrl?: string;
}) {
  const token = randomString(32);
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const hashedToken = await createHash(`${token}${env.NEXTAUTH_SECRET}`);

  await prisma.verificationToken.deleteMany({
    where: {
      identifier: params.email
    }
  });

  await prisma.verificationToken.create({
    data: {
      identifier: params.email,
      token: hashedToken,
      expires
    }
  });

  const callbackUrl = params.callbackUrl ?? `${env.NEXT_PUBLIC_APP_URL}/dashboard`;
  const url = new URL("/api/auth/callback/resend", env.NEXT_PUBLIC_APP_URL);
  url.searchParams.set("callbackUrl", callbackUrl);
  url.searchParams.set("token", token);
  url.searchParams.set("email", params.email);

  return {
    url: url.toString(),
    expires
  };
}

export async function sendInviteEmail(params: {
  email: string;
  inviteUrl: string;
  inviterName: string;
  organizationName: string;
}) {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const host = formatHost(env.NEXT_PUBLIC_APP_URL);

  await resend.emails.send({
    from: env.EMAIL_FROM,
    to: params.email,
    subject: `Join ${params.organizationName} on ${host}`,
    html: inviteHtml(params),
    text: inviteText(params)
  });
}
