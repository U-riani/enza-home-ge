# ENZA HOME Georgia

Customer-facing furniture e-commerce storefront and administration system for the Georgian market.

## Technology stack

Next.js App Router, React, TypeScript, Tailwind CSS, Supabase (PostgreSQL and Auth), Vercel Blob, and a read-only APEX ERP mirror. See `package.json` and its lockfile for versions.

## Local development

Use a supported Node.js 22 release and npm. Python 3 is needed for optional smoke checks; Bash is needed for shell-based tests (Git Bash or WSL on Windows).

```bash
npm ci
npm run dev
```

Open http://localhost:3200. Keep only these active environment files and matching templates in the website root:

| Private file (ignored) | Tracked template | Purpose |
| --- | --- | --- |
| `.env.local` | `.env.local.example` | Local website and database |
| `.env.legacy.local` | `.env.legacy.local.example` | Authorized hosted ENZA source reads |

Copy a template only for a new setup; never overwrite working credentials. Never use production credentials as the local website database. The hosted ENZA source is used only by explicit GET-only import commands. The former GTEX mirror configuration is archived; see [historical mirror setup](description/REFACTOR.md#historical-company-mirror-configuration).

```bash
npm test
npm run build
```

See [development and deployment](description/DEVELOPMENT.md) for configuration, tests, and safe release procedures. The existing `npm run lint` command requires compatibility verification with the installed Next.js version.

## Repository structure

| Path | Purpose |
| --- | --- |
| `src/app/[lang]/` | Georgian and English storefront routes |
| `src/app/admin/` | Administration screens |
| `src/app/api/` | Server-side API routes |
| `src/components/` | Shared and feature-specific UI |
| `src/lib/` | Domain logic, data access and integrations |
| `src/data/` | Static data and translations |
| `supabase/` | SQL migrations, seeds and verification scripts |
| `erp-sync/` | Standalone read-only ERP export utility |
| `tests/` | Automated regression tests |
| `description/` | Project documentation and historical audit records |
| `datasets/` | Catalogue source CSVs and historical audit datasets |

## Documentation

- [Architecture](description/ARCHITECTURE.md)
- [Development and deployment](description/DEVELOPMENT.md)
- [Database](description/DATABASE.md)
- [ERP integration](description/ERP.md)
- [Data authority](description/AUTHORITY.md)
- [Roles and permissions](description/ROLES.md)
- [Payments](description/PAYMENTS.md)
- [Assets and brand content](description/ASSETS.md)
- [Historical audit records](description/history/INDEX.md)

Historical records preserve earlier catalogue decisions and audit evidence, not current deployment status. Verify the code, database schema and environment before making operational changes.

## Branch workflow

Use `dev` for development and testing. Changes to `main` should be reviewed and approved before merging. This documentation does not configure branch protection or deployment settings.

## Refactor branch

See [refactor baseline and local setup](description/REFACTOR.md). ERP component drafts are preparation only; the legacy checkout is not safe for composite products yet.
