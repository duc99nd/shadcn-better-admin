## Summary

<!-- Describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix
- [ ] New feature
- [ ] Security hardening
- [ ] Documentation / DX

## Security & Quality Checklist

- [ ] All custom API routes enforce `requireActiveSession()` / `requireAdminSession()` (or `requireNonImpersonatedSession()` for security controls)
- [ ] All custom mutating routes (`POST`, `PATCH`, `DELETE`) enforce `verifySameOrigin(request)`
- [ ] Sensitive mutations record audit logs via `guard.recordAudit(...)` without leaking secrets or raw tokens
- [ ] UI adheres to `DESIGN.md` (WCAG 2.2 AA in Light & Dark, `tabular-nums`, density modes)
- [ ] Added or updated Vitest / Playwright test coverage
- [ ] Verified locally:
  - `npm run lint` (`--max-warnings 0`)
  - `npm run typecheck`
  - `npm run format:check`
  - `npm run test`
  - `npm run build`
  - `npm run test:e2e`
