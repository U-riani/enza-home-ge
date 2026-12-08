# Development and deployment

## Setup

Use Node.js 22, npm and a separate Supabase development project. Run `npm ci` and `npm run dev` from the repository root. Development and start scripts use port 3200. Keep `.env.local` untracked and obtain credentials through authorized service administrators.

## Environment variables

These names are used in the reviewed code; this is not a copy of the production environment.

| Variables | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project and public client key |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-only database operations |
| `ADMIN_USER`, `ADMIN_PASSWORD` | HTTP Basic admin perimeter |
| `NEXT_PUBLIC_SITE_URL`, `ALLOW_INDEXING` | Canonical site URL and indexing gate |
| `BLOB_READ_WRITE_TOKEN` | Server-side Vercel Blob operations |
| `CRON_SECRET` | Scheduled request authentication |
| `ERP_DB_HOST`, `ERP_DB_PORT`, `ERP_DB_NAME`, `ERP_DB_USER`, `ERP_DB_PASSWORD` | Read-only ERP mirror |
| `RESEND_API_KEY`, `NOTIFY_EMAIL_TO`, `NOTIFY_EMAIL_FROM` | Email notifications |
| `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER` | SMS configuration; GoSMS aliases: `GOSMS_API_KEY`, `SENDER_NAME` |
| `BOG_ENVIRONMENT`, `BOG_PUBLIC_KEY`, `BOG_SECRET_KEY` | Bank of Georgia gateway |

Keep indexing disabled and use sandbox or disabled external services in development. Do not share production database, ERP, payment or notification credentials with preview deployments. Keep card payments disabled unless a controlled sandbox test is planned.

## Testing and release

- `npm test` runs TypeScript regression tests and Bash checks. On Windows use WSL or compatible Bash.
- `npm run build` checks the production build; use development data when needed.
- `npm run smoke` invokes the Python smoke script; review its target and actions first.
- The existing `npm run lint` uses `next lint`; verify framework compatibility separately.
- Review migration differences, back up the target, test on staging and obtain approval before production migrations.
- Review `/admin/launch` before enabling production payments, indexing or scheduled jobs.
- Deploy approved changes only. Vercel configuration exists, but actual hosting, environment separation and branch protection must be checked in the relevant dashboards.

## Scheduled jobs

`vercel.json` schedules stock synchronization at 01:00 UTC (05:00 Tbilisi) and stock health checks at 04:00 UTC (08:00 Tbilisi). Both require the configured cron secret. See [ERP integration](ERP.md).
