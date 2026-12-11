# CLAUDE.md

@AGENTS.md

## Claude Code Configuration

- **Path-scoped guardrails:** See `.claude/rules/server-invariants.md`, `.claude/rules/client-conventions.md`, and `.claude/rules/testing-and-verification.md`.
- **Tool permissions & denied actions:** Enforced in `.claude/settings.json` (blocks `.env` access and destructive git/shell commands).
- **Local preview server:** Configured in `.claude/launch.json` (`npm run dev` on port `5173`).

## Working Agreements

- Before changing server business logic, write or update the failing integration test in `server/test/` first, observe it fail, then implement the fix.
- Keep changes minimal and scoped to the request; do not introduce unrequested dependencies or auth shortcuts beyond what is documented in `README.md` and `docs/DECISIONS.md`.
- Run `npm run verify` (`typecheck`, `test`, and client `build`) after the final edit before concluding.
