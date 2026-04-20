import fs from "node:fs";
import path from "node:path";

type Requirement = {
  key: string;
  aliases?: string[];
  type?: "string" | "url";
};

const required: Requirement[] = [
  { key: "DATABASE_URL" },
  { key: "DIRECT_URL" },
  { key: "NEXTAUTH_SECRET", aliases: ["AUTH_SECRET"] },
  { key: "NEXTAUTH_URL", type: "url" },
  { key: "GOOGLE_CLIENT_ID", aliases: ["AUTH_GOOGLE_ID"] },
  { key: "GOOGLE_CLIENT_SECRET", aliases: ["AUTH_GOOGLE_SECRET"] },
  { key: "GEMINI_API_KEY" },
  { key: "RESEND_API_KEY", aliases: ["AUTH_RESEND_KEY"] },
  { key: "UPSTASH_REDIS_REST_URL", type: "url" },
  { key: "UPSTASH_REDIS_REST_TOKEN" },
  { key: "CRON_SECRET" },
  { key: "NEXT_PUBLIC_APP_URL", type: "url" }
];

const dotenvFiles = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local"
];

function loadDotEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, "utf8");

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed
      .slice(separatorIndex + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function resolveValue(requirement: Requirement) {
  const keys = [requirement.key, ...(requirement.aliases ?? [])];

  for (const key of keys) {
    const value = process.env[key];

    if (value && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

function validateUrl(value: string) {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

for (const file of dotenvFiles) {
  loadDotEnvFile(path.join(process.cwd(), file));
}

if (!process.env.NEXTAUTH_URL && process.env.NEXT_PUBLIC_APP_URL) {
  process.env.NEXTAUTH_URL = process.env.NEXT_PUBLIC_APP_URL;
}

const missing: string[] = [];
const invalid: string[] = [];

for (const requirement of required) {
  const value = resolveValue(requirement);

  if (!value) {
    missing.push(requirement.key);
    continue;
  }

  if (requirement.type === "url" && !validateUrl(value)) {
    invalid.push(requirement.key);
  }
}

if (missing.length > 0 || invalid.length > 0) {
  console.error("Environment validation failed.");

  if (missing.length > 0) {
    console.error(`Missing: ${missing.join(", ")}`);
  }

  if (invalid.length > 0) {
    console.error(`Invalid URL values: ${invalid.join(", ")}`);
  }

  process.exit(1);
}

console.log(
  `Environment validation passed for ${required.length} required variables.`
);
