# ComplianceIQ

ComplianceIQ is an AI-powered compliance operations platform built for teams that need to understand regulations, upload company documents, identify compliance gaps, and turn findings into actionable remediation tasks.

The application is now oriented around an India-first workflow:
- upload company PDFs such as policies, audit reports, vendor agreements, circulars, and regulatory notices
- extract the exact obligations and clauses from those PDFs
- score business impact as `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, or `INFORMATIONAL`
- generate follow-up tasks automatically
- ask grounded questions in chat against stored regulations and uploaded documents

It still includes a broader multi-source ingestion pipeline for public regulations, but the strongest current workflow is India-specific compliance analysis plus grounded AI assistance.

## What The Application Does

At a high level, ComplianceIQ helps a company do four things:

1. Collect compliance material
   - public regulations from external sources
   - private company PDFs uploaded by users

2. Convert documents into AI-ready knowledge
   - extract text
   - chunk content
   - generate embeddings
   - store vectors in Postgres with pgvector

3. Analyze risk for a specific organization
   - compare the regulation or uploaded document to the company context
   - identify affected departments
   - assign severity and risk score
   - generate remediation steps

4. Operationalize follow-up
   - create compliance tasks
   - send notifications and alerts
   - retain audit logs
   - answer user questions through grounded chat

## Current Product Focus

The current product is best thought of as:
- an India-specific compliance workspace
- plus a general regulation ingestion and retrieval platform underneath it

The India-specific flow is available from the Regulations page and is designed for cases like:
- DPDP readiness
- CERT-In reporting and incident handling
- RBI, SEBI, MCA, labour, payroll, tax, and sector circular review
- vendor agreement and DPA review
- internal policy gap analysis
- audit report review

## Core User Workflows

### 1. Upload a company PDF and analyze it

On the Regulations page, a user can:
- upload a PDF
- specify document type
- add company-specific context

The system then:
- uploads the file to Supabase Storage
- sends the PDF to Gemini for structured extraction
- stores the result as a `CUSTOM` regulation tied to that organization
- embeds the extracted text into pgvector
- runs AI analysis against organization context
- creates a `RiskItem`
- generates remediation tasks

This is the most important workflow in the app right now.

### 2. Ask the assistant questions

The chat assistant:
- retrieves relevant chunks from pgvector
- builds grounded context
- answers using Gemini
- includes source citations
- allows users to attach a regulation directly into chat

Example questions:
- "What are my GDPR obligations for user data?"
- "Which part of this uploaded vendor agreement creates compliance risk in India?"
- "What should I prioritize this month?"

### 3. Review risks and tasks

After analysis, the app creates:
- a risk item with score, severity, confidence, deadline, and impacted departments
- task suggestions derived from AI action steps
- notifications for admins and compliance officers

### 4. Track auditability

The platform keeps:
- audit log entries for important actions
- notifications and alerts
- generated remediation tasks
- organization-scoped compliance records

## Main Features

### India-Specific Compliance Workspace

- India-focused AI guidance in regulation analysis
- PDF upload for company documents
- private organization-scoped `CUSTOM` regulations
- company-context-aware risk scoring
- grounded chat over uploaded and public material

### Regulation Ingestion

Public ingestion pipeline currently includes:
- Federal Register
- EUR-Lex
- SEC
- GDPR-focused retrieval

The platform also supports:
- uploaded private regulations and company PDFs

### AI Analysis

- Gemini-based structured extraction and analysis
- RAG retrieval via pgvector
- organization-aware risk scoring
- severity assignment and confidence scoring
- action step generation
- task generation from AI output

### Chat Assistant

- streaming responses
- grounded citations
- attached regulation context
- local thread history in the UI
- export conversation to PDF

### Operations Layer

- role-based access control
- notifications
- alerts
- audit trail
- cron-based background jobs
- task queue and status changes

## Architecture

### Application Stack

- Framework: Next.js 14 App Router
- Language: TypeScript
- Database: PostgreSQL via Supabase
- ORM: Prisma 5
- Vector Search: pgvector
- Auth: Auth.js v5 with Google OAuth and Resend magic links
- Storage: Supabase Storage
- Jobs: BullMQ + Redis / Upstash
- AI: Google Gemini
- UI: Tailwind CSS + shadcn-style components
- Tests: Vitest + Playwright
- Deployment: Vercel + Supabase + Upstash

### AI Models Used

| Feature | Model |
|---|---|
| Regulation analysis | `gemini-2.5-flash` |
| Compliance chat | `gemini-2.5-flash` with `gemini-2.5-flash-lite` fallback |
| PDF extraction | `gemini-2.5-flash` with `gemini-2.5-flash-lite` fallback |
| Embeddings | `gemini-embedding-001` |

### Data Flow

Typical document flow:

1. document enters the system
2. regulation record is stored in Postgres
3. content is chunked
4. embeddings are written to `regulation_chunks`
5. AI analysis creates `risk_items`
6. task generation creates `compliance_tasks`
7. users query the assistant against grounded retrieval

## Project Structure

```text
app/               App Router pages and API routes
components/        Feature UI and reusable UI primitives
lib/               AI, auth, audit, db, jobs, notifications, utils
pages/             Minimal compatibility pages
prisma/            Prisma schema and SQL migrations
scripts/           Setup, seed, maintenance, and scraping scripts
supabase/          Supabase SQL migrations
tests/             Unit and E2E tests
docs/              Production and operational documentation
```

## Current Functional Areas

These parts are actively wired and usable:
- authentication
- dashboard shell
- regulation feed and analysis
- India PDF upload workflow
- embeddings and retrieval
- grounded chat
- task generation
- notifications
- audit logging
- scraping pipeline

These parts are present but still partly scaffolded or lighter-weight than the core flows:
- some dashboard metrics and views are still a mix of real data and presentation scaffolding
- settings and billing are not fully productized
- ingestion source quality depends on public source availability and filter breadth

## How To Use The App

### Recommended First Run

1. Start the app locally.
2. Sign in.
3. Go to `/regulations`.
4. Upload a company PDF.
5. Add company context:
   - what data you store
   - what systems or vendors you use
   - what teams are affected
6. Let the platform analyze the document.
7. Review:
   - risk score
   - severity
   - impacted departments
   - extracted obligations
   - generated tasks
8. Open chat and ask follow-up questions grounded in that document.

### Good Input Examples

Strong company context improves results. Examples:
- "We are an Indian SaaS company storing customer PII, KYC records, support logs, and employee payroll data."
- "We rely on cloud vendors and external processors for analytics, email, and ticketing."
- "We need incident reporting, vendor oversight, and retention controls aligned with Indian regulations."

### Best Document Types To Upload

- internal information security policies
- privacy policies
- vendor contracts and DPAs
- audit observations
- RBI or SEBI circular PDFs
- board or governance compliance memos
- HR, payroll, and labour compliance documents

## Local Setup

1. Copy the environment template:

```bash
cp .env.example .env
```

2. Update `.env`.

For test-only local runs without live AI calls:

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

5. Validate the environment:

```bash
npm run validate-env
```

6. Generate Prisma client:

```bash
npx prisma generate
```

7. Apply migrations if you are using a local Prisma-managed database:

```bash
npx prisma migrate dev
```

8. Seed demo data:

```bash
npm run seed
```

9. Start the app:

```bash
npm run dev
```

## Environment Variables

Important variables are defined in [.env.example](/D:/vibe%20project/Compliance/.env.example).

### Required Core Variables

- `NEXT_PUBLIC_APP_URL`
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `DATABASE_URL`
- `DIRECT_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`
- `REDIS_URL`

### Important Optional Variables

- `SUPABASE_STORAGE_BUCKET`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `CRON_SECRET`
- `SLACK_WEBHOOK_URL`

### Embedding Settings

- `EMBEDDING_MODEL=gemini-embedding-001`
- `EMBEDDING_DIMENSION=768`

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

### Maintenance Scripts

Clear and regenerate embeddings:

```bash
npx tsx scripts/clear-embeddings.ts
npm run scrape
```

## Testing

Run unit tests:

```bash
npm run test:unit
```

Run E2E tests:

```bash
npm run test:e2e
```

Run coverage:

```bash
npm run test:coverage
```

Recommended verification pass:

```bash
npm run type-check
npx prisma generate
npm run build
npm run test:all
```

## Deployment

Production targets:
- Frontend and API: Vercel
- Database and Storage: Supabase
- Queue / rate limiting: Upstash + Redis

Key deployment files:
- [vercel.json](/D:/vibe%20project/Compliance/vercel.json)
- [docs/production-checklist.md](/D:/vibe%20project/Compliance/docs/production-checklist.md)
- [supabase/migrations](/D:/vibe%20project/Compliance/supabase/migrations)
- [.github/workflows/ci.yml](/D:/vibe%20project/Compliance/.github/workflows/ci.yml)
- [.github/workflows/deploy.yml](/D:/vibe%20project/Compliance/.github/workflows/deploy.yml)

Configured cron jobs:
- `/api/cron/scrape`
- `/api/cron/weekly-digest`
- `/api/cron/deadline-reminders`

## Scalability

### What Scales Well Right Now

- single-repo deployment on Vercel
- Supabase Postgres for transactional storage
- pgvector retrieval over regulation chunks
- organization-scoped records
- background processing with BullMQ
- storage of uploaded PDFs in Supabase Storage
- streaming chat responses

### Current Practical Scalability Profile

Today the system is best suited for:
- internal company use
- pilot deployments
- small to medium compliance teams
- moderate document volumes
- moderate chat traffic

It is not yet optimized for:
- very high upload throughput
- heavy concurrent AI analysis across many organizations
- high-volume background worker fleets
- large-scale enterprise document ingestion with strong queue isolation

### Current Constraints

1. Queue concurrency is intentionally conservative.
   - background embedding work is currently tuned carefully because Supabase connection pressure caused connection resets earlier
   - worker concurrency is kept low for stability

2. AI calls depend on Gemini availability.
   - the app includes model fallback logic
   - external provider latency and rate limits still affect user experience

3. Retrieval quality depends on stored content quality.
   - public source data can be sparse or noisy
   - company-uploaded PDFs generally produce the best results

4. PDF upload currently targets a focused workflow.
   - one PDF per upload request
   - 10MB size cap
   - extraction quality depends on the source PDF structure

5. Some product surfaces are not fully hardened yet.
   - several pages are functional but still evolving from scaffold to production-grade workflows

### What Would Improve Scalability Next

- dedicated worker deployment separate from the web app
- queue partitioning by organization or job type
- explicit job retry dashboards
- stronger PDF parsing pipeline before LLM extraction
- better chunking and larger per-document chunk counts
- richer monitoring and alerting on AI latency and queue failures
- per-tenant rate controls and quota management

## Security And Multi-Tenancy

The app includes:
- Auth.js authentication
- organization-scoped records
- role-based access control
- audit logs
- notification history
- Supabase RLS migration files
- protected cron endpoints
- API rate limiting

Still recommended before a serious production rollout:
- rotate all secrets
- verify RLS policies in the actual deployed database
- add external error monitoring
- validate upload file scanning policy if handling sensitive documents

## Known Limitations

- Prisma migrations may not cleanly own an already-existing Supabase database unless migration history is baselined
- public regulatory sources can return uneven data depending on current external feeds
- some UI sections still include presentation-layer scaffolding while the core AI flows are real
- the strongest analysis quality comes from uploaded, company-specific PDFs rather than generic public feeds

## When This Application Is A Good Fit

ComplianceIQ is a good fit if you want:
- AI-assisted compliance review for Indian business operations
- document-grounded risk detection
- a way to turn policies and circulars into tasks
- an internal compliance cockpit for a startup, SMB, or growing operations team

It is a weaker fit if you need:
- a fully finished enterprise GRC suite
- mature workflow orchestration across many departments and subsidiaries
- guaranteed regulatory coverage across all jurisdictions without human review

## Recommended Next Product Steps

If you continue building this app, the highest-value next steps are:
- make the dashboard fully India-specific
- add bulk PDF upload and document library views
- improve citation extraction with page-level references
- add richer risk mapping against DPDP, CERT-In, RBI, SEBI, and labour frameworks
- add policy-to-control mapping
- support evidence upload against tasks
- add approval workflow for legal and compliance review

## Notes

- The main application uses the App Router.
- A minimal `pages/` directory exists only for compatibility.
- If your database credentials are wrong, scraping, migrations, embedding maintenance, and chat retrieval will fail.
- If you previously changed embedding dimensions or providers, clear and rebuild embeddings before debugging retrieval quality.
