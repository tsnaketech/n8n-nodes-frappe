# CLAUDE.md

All guidance for agents working in this repository lives in [AGENTS.md](AGENTS.md).
Read it before making any change — it is the single source of truth, and this file
is only a pointer to it.

Note: `AGENTS.md` is written in French (the project's working language). Keep it that
way when updating it, and keep this file as a pointer only — do not duplicate its
content here, or the two will drift apart.

Quick orientation, in `AGENTS.md`:

- **Project state** — `n8n-nodes-frappe`, the generic node of a seven-package family;
  it drives any doctype of a Frappe or ERPNext site.
- **Rule zero** — the credential and the transport are **copied**, never rewritten,
  and the SPA-path fix in the credential test must not be undone.
- **Structure** — where the node, its methods, descriptions, credential and icons
  live, and why `package.json` → `n8n.nodes` / `n8n.credentials` must be updated
  alongside any node rename.
- **Commands** — `npm run build` / `lint` / `dev` / `release`. There are no tests
  and no test runner; do not invent `npm test`.
- **Verification** — how to drive the compiled node through a stubbed
  `IExecuteFunctions` against a live site, and what that run has to cover.
- **Conventions** — language split (English code, French `AGENTS.md`), Prettier and
  ESLint setup, the sentence-count final-period rule, TypeScript strictness.
- **n8n patterns** — building the request body inside the item loop, `pairedItem`,
  `continueOnFail`, error wrapping, doctype meta read at run time.
- **Docs and publishing** — the four translated READMEs, `docs/CREDENTIALS.md`, and
  tag-triggered npm publishing with provenance.
