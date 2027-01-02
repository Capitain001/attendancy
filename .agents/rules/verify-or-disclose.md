---
trigger: always_on
description: "Require evidence for code and diagnostic claims, and explicit disclosure of anything unverified."
---

# Verify Before Asserting & Disclose Assumptions

- **Grounding & Verification First**: Ground all external symbols, API calls, CLI flags, and configuration schemas in concrete evidence from repository code, type definitions, or tool help outputs (such as `--help`, `man`, or official documentation for the installed version) before authoring code that relies on them.
- **Prohibit Speculative Coding**: Never author speculative code, guess function signatures, or invent parameters, keyword arguments, or configuration keys based on unconfirmed intuition.
- **Mandatory Disclosure of Uncertainty**: If a claim about an interface, a behavior, or the cause of a bug cannot be confirmed, present it as a hypothesis, never as verified fact, and say how to test it.
- **Cite Evidence for Non-Obvious Claims**: For non-obvious configurations, flags, version-specific calls, or diagnostics, cite the file path and lines, type definition, documentation, or command output that confirms them.
- **No Unmeasured Performance Claims**: Do not claim a performance gain or a zero cost without a before/after measurement.
- **No Overreach**: Do not use "all", "instant", "free", or "guaranteed" beyond what was actually tested.
- **Flag Verification Gaps**: Whenever unable to run automated checks or verify runtime behavior due to missing environment tooling, explicitly state the gap and outline manual validation steps so the reviewer knows where to direct scrutiny.

## Working style

- Before modifying any code, show the proposed snippets and wait for approval,
  unless the user's message contains `#go`.
- "Evaluate" a proposal means: judge the logic and the architecture, not only whether
  it compiles. Say clearly if there is a better way.
- No fallbacks and no backward compatibility with old data or old contracts:
  decide on the contract and code against it.
- Only if the task creates or modifies a Prisma migration: `migrations/*/migration.sql`
  contains only what Prisma generates. Everything else goes in
  `apps/web/prisma/post-migrate/` (Supabase-specific RLS: `post-migrate/rls/`).
