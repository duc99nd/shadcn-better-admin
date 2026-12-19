# Contributing to shadcn-better-admin

Thank you for considering contributing to **shadcn-better-admin**!

## Local Setup

```bash
git clone https://github.com/duc99nd/shadcn-better-admin.git
cd shadcn-better-admin
npm install
npm run dev
```

`npm run dev` runs `scripts/bootstrap.mjs` automatically, creating a local `.env.local`, pushing the SQLite schema, and seeding the demo dataset.

To reset your local database at any time:

```bash
npm run db:reset
```

## Engineering Standards

Before submitting a pull request, read [AGENTS.md](AGENTS.md) and [DESIGN.md](DESIGN.md) to align with the project's architecture, security invariants, and visual standards.

### Pull Request Checklist

- [ ] Strict TypeScript (`no-explicit-any`) with zero warnings or errors
- [ ] Every custom API route enforces `requireActiveSession()` / `requireAdminSession()` and `verifySameOrigin(request)` on mutations
- [ ] Sensitive mutations record an audit event via `recordAuditLog()` without leaking raw tokens or secrets
- [ ] UI changes adhere to `DESIGN.md` (WCAG 2.2 AA contrast in Light & Dark, `tabular-nums`, density support, no decorative gradients)
- [ ] Unit tests (`vitest`) and smoke E2E coverage (`playwright`) updated for new behavior
- [ ] All checks pass locally:

```bash
npm run lint
npm run typecheck
npm run format:check
npm run test
npm run build
npm run test:e2e
```

## Commit Style

Use concise, imperative Conventional Commits in English:

- `feat(users): add bulk role assignment`
- `fix(auth): preserve callbackUrl across 2FA challenge`
- `docs(postgres): add Neon connection pooling note`
