# ComplianceIQ

ComplianceIQ is an AI-powered compliance operations platform built with Next.js 14, Prisma, PostgreSQL, pgvector, Auth.js, BullMQ, and Google Gemini.

It helps teams:
- monitor regulations from multiple sources
- analyze regulatory impact for a specific organization
- generate compliance risks and remediation tasks
- chat with a grounded compliance assistant using RAG
- track alerts, notifications, and audit history

## Stack

- Framework: Next.js 14 App Router
- Language: TypeScript
- Database: PostgreSQL / Supabase
- ORM: Prisma 5
- Vector search: pgvector
- Auth: Auth.js v5 with Google OAuth and Resend magic links
- Jobs: BullMQ + Redis / Upstash
- AI: Google Gemini (`gemini-2.5-flash`, `gemini-embedding-001`)
- Styling: Tailwind CSS + shadcn/ui-style components
- Testing: Vitest + Playwright
- Deployment: Vercel + Supabase + Upstash

## Core Features

- Regulation ingestion from Federal Register, EUR-Lex, SEC, and GDPR sources
- Background scraping and regulation processing jobs
- Embedding pipeline for regulation chunks and semantic retrieval
- AI regulation analysis that creates structured risk items
- Automatic compliance task generation from AI action steps
- Dashboard with risk stats, heatmap, regulation feed, and task queue
- AI compliance assistant chat with citations
- Alerts, notifications, weekly digests, and deadline reminders
- Audit trail with export/report support
- Team management and role-based access control

## Project Structure

```text
app/               App Router pages and API routes
components/        UI and feature components
lib/               AI, auth, audit, db, jobs, notifications, utils
pages/             Minimal Next pages compatibility files
prisma/            Prisma schema and migrations
scripts/           Utility and maintenance scripts
supabase/          SQL migrations for Supabase-specific setup
tests/             Unit and E2E tests
docs/              Deployment and production docs
```

## Local Setup

1. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

2. Update `.env` with the values you need.

   For local test runs without real AI calls, you can use:

   ```bash
   GEMINI_API_KEY=test
   ```

3. Start local infrastructure:

   ```bash
   docker compose up -d
   ```

4. Install dependencies:

   ```bash
   npm install --legacy-peer-deps
   ```

   `--legacy-peer-deps` is currently needed because `react-diff-viewer` has older peer metadata.

5. Validate environment variables:

   ```bash
   npm run validate-env
   ```

6. Generate the Prisma client:

   ```bash
   npx prisma generate
   ```

7. Run migrations:

   ```bash
   npx prisma migrate dev
   ```

8. Seed the database:

   ```bash
   npm run seed
   ```

9. Start the app:

   ```bash
   npm run dev
   ```

## Environment Variables

Important variables are defined in [.env.example](/D:/vibe%20project/Compliance/.env.example).

Main groups:
- App URLs: `NEXT_PUBLIC_APP_URL`, `NEXTAUTH_URL`
- Auth: `NEXTAUTH_SECRET`, Google OAuth keys, Resend key
- Database: `DATABASE_URL`, `DIRECT_URL`
- Supabase: URL, anon key, service role key
- AI: `GEMINI_API_KEY`
- Embeddings: `EMBEDDING_MODEL`, `EMBEDDING_DIMENSION`
- Jobs and rate limiting: `REDIS_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- Cron and notifications: `CRON_SECRET`, `SLACK_WEBHOOK_URL`, `RESEND_WEBHOOK_SECRET`

Compatibility aliases are still accepted by the runtime parser:
- `AUTH_SECRET`
- `AUTH_GOOGLE_ID`
- `AUTH_GOOGLE_SECRET`
- `AUTH_RESEND_KEY`

## AI Configuration

ComplianceIQ uses Google Gemini for all AI features.

### Models used

| Feature | Model |
|---|---|
| Risk analysis | `gemini-2.5-flash` |
| Compliance chat | `gemini-2.5-flash` |
| Embeddings | `gemini-embedding-001` |

### Gemini API key

Get a key from:

https://aistudio.google.com/app/apikey

Then set:

```bash
GEMINI_API_KEY=your-key
```

### Embeddings

- Vector dimension: `768`
- Embedding model: `gemini-embedding-001`
- Database columns use `vector(768)`
- If you previously stored older embeddings, clear and regenerate them:

```bash
npx tsx scripts/clear-embeddings.ts
npm run scrape
```

## Useful Scripts

```bash
npm run dev
npm run build
npm run lint
npm run type-check
npm run validate-env
npm run seed
npm run scrape
npm run test:unit
npm run test:e2e
npm run test:coverage
npm run test:all
```

## Testing

Unit tests:

```bash
npm run test:unit
```

E2E tests:

```bash
npm run test:e2e
```

Coverage:

```bash
npm run test:coverage
```

Full verification:

```bash
npm run type-check
npx prisma generate
npm run build
npm run test:all
```

## Deployment

Production deployment targets:
- Frontend and API: Vercel
- Database and storage: Supabase
- Redis and rate limiting: Upstash

Related files:
- [vercel.json](/D:/vibe%20project/Compliance/vercel.json)
- [docs/production-checklist.md](/D:/vibe%20project/Compliance/docs/production-checklist.md)
- [.github/workflows/ci.yml](/D:/vibe%20project/Compliance/.github/workflows/ci.yml)
- [.github/workflows/deploy.yml](/D:/vibe%20project/Compliance/.github/workflows/deploy.yml)
- [supabase/migrations](/D:/vibe%20project/Compliance/supabase/migrations)

Configured cron jobs:
- `/api/cron/scrape`
- `/api/cron/weekly-digest`
- `/api/cron/deadline-reminders`

## Notes

- Prisma migrations and embedding maintenance require a working local Postgres connection.
- If your local `DATABASE_URL` credentials do not match the running database on port `5432`, migration and maintenance scripts will fail until that is fixed.
- The app includes a minimal `pages/` directory for Next.js compatibility during production builds, while the main application still uses the App Router.
