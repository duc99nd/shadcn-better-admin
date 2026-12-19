@AGENTS.md

## Claude Code Quick Commands

- Format code automatically: `npm run format`
- Verify before finishing a task: `npm run lint && npm run typecheck && npm run format:check && npm run test`
- Reset local demo SQLite database: `npm run db:reset`
- Run full Playwright smoke suite: `npm run test:e2e`
- Load project skills from `.agents/skills/` (`add-admin-module`, `security-auth-review`, `industrial-ui-polish`) when implementing or reviewing features.
