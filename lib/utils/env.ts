import { z } from "zod";

const normalizedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_APP_URL:
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  NEXTAUTH_URL:
    process.env.NEXTAUTH_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000",
  NEXTAUTH_SECRET:
    process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "",
  AUTH_SECRET: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "",
  DATABASE_URL: process.env.DATABASE_URL,
  DIRECT_URL: process.env.DIRECT_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_STORAGE_BUCKET:
    process.env.SUPABASE_STORAGE_BUCKET ?? "compliance-documents",
  GOOGLE_CLIENT_ID:
    process.env.GOOGLE_CLIENT_ID ?? process.env.AUTH_GOOGLE_ID ?? undefined,
  GOOGLE_CLIENT_SECRET:
    process.env.GOOGLE_CLIENT_SECRET ??
    process.env.AUTH_GOOGLE_SECRET ??
    undefined,
  AUTH_GOOGLE_ID:
    process.env.AUTH_GOOGLE_ID ?? process.env.GOOGLE_CLIENT_ID ?? undefined,
  AUTH_GOOGLE_SECRET:
    process.env.AUTH_GOOGLE_SECRET ??
    process.env.GOOGLE_CLIENT_SECRET ??
    undefined,
  RESEND_API_KEY:
    process.env.RESEND_API_KEY ?? process.env.AUTH_RESEND_KEY ?? undefined,
  AUTH_RESEND_KEY:
    process.env.AUTH_RESEND_KEY ?? process.env.RESEND_API_KEY ?? undefined,
  EMAIL_FROM: process.env.EMAIL_FROM,
  SLACK_WEBHOOK_URL: process.env.SLACK_WEBHOOK_URL,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  EMBEDDING_MODEL: process.env.EMBEDDING_MODEL ?? "gemini-embedding-001",
  EMBEDDING_DIMENSION: process.env.EMBEDDING_DIMENSION ?? 768,
  REDIS_URL: process.env.REDIS_URL,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  RESEND_WEBHOOK_SECRET: process.env.RESEND_WEBHOOK_SECRET,
  CRON_SECRET: process.env.CRON_SECRET,
  DEFAULT_ORGANIZATION_SLUG:
    process.env.DEFAULT_ORGANIZATION_SLUG ?? "acme-financial",
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info"
};

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXTAUTH_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().min(1),
  AUTH_SECRET: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default("compliance-documents"),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  AUTH_GOOGLE_ID: z.string().min(1).optional(),
  AUTH_GOOGLE_SECRET: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  AUTH_RESEND_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().email().or(z.string().regex(/.+<.+@.+>/)),
  SLACK_WEBHOOK_URL: z.string().url().optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  EMBEDDING_DIMENSION: z.coerce.number().int().positive().default(768),
  REDIS_URL: z.string().min(1),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  RESEND_WEBHOOK_SECRET: z.string().optional(),
  CRON_SECRET: z.string().min(1).optional(),
  DEFAULT_ORGANIZATION_SLUG: z.string().default("acme-financial"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info")
});

export const env = envSchema.parse(normalizedEnv);
