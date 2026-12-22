# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (current focus):** Independent teachers using Attendancy's standalone personal mode (`personal`) without institutional dependency — organizing their own classes, courses, student rosters, planned sessions, and attendance tracking.
- **Secondary (broader institutional platform):** Higher-education institutions in Francophone West Africa across five roles: Direction (organization owner and oversight), Admin (daily academic configuration and scheduling), Teacher (session check-in and attendance), Student (schedule, attendance history, absence justifications), and Parent (child attendance and justifications).

## Product Purpose

Attendancy unifies academic scheduling and verifiable attendance tracking around a single source of truth: the planned session (*la séance planifiée*). It replaces paper attendance sheets, manual spreadsheets, and fragmented messaging groups with conflict-free planning, verifiable attendance records, and reliable attendance visibility — usable immediately by an individual teacher in personal mode or across a full institution.

## Positioning

Session-anchored integrity: every attendance record belongs to a real planned session (no out-of-session check-ins), backed by database-level anti-conflict constraints, immutable attendance facts with traced corrections, and verifiable check-in workflows (rotating QR tokens, teacher/GPS verification). Unlike institution-only ERP tools, teachers can adopt Attendancy standalone in personal mode without waiting for school-wide onboarding.

## Operating Context

Monorepo powering multiple interfaces sharing one UI library (`packages/ui`):
- `apps/web` — Next.js 16 web application (backend + frontend, including `/personal/[slug]/teacher/*` and institutional routes)
- `apps/teacher` — Vite + TanStack Router + Tauri v2 desktop/mobile app dedicated to teachers
- `apps/desktop` — Vite + Tauri v2 desktop shell
- `apps/chat` — messaging client

Teachers use the product in classrooms and on the go across desktop browsers and Tauri desktop/mobile shells.

## Capabilities and Constraints

- **Confirmed personal teacher capabilities:** classes, courses, student lists and invitations, planning, session management, attendance taking, and notifications (`apps/web/src/app/(app)/personal/[slug]/teacher/*`, `apps/teacher`).
- **Confirmed institutional capabilities (secondary priority right now):** multi-tenant isolation (`orgId` server-side only), guided setup wizard, conflict-free recurring scheduling, absence justification workflows, and immutable audit logging.
- **Out of scope:** finance, HR, payroll, campus life, cafeteria, and boarding.
- **Technical constraints:** French-first UI (`lang="fr"`), shared design system across web and Tauri/Android WebViews (older Android WebViews require CSS fallbacks where features like `oklch()` are unsupported), strict multi-tenant data isolation.
- **Undecided:** public landing/marketing copy, pricing presentation, and formal brand voice guidelines beyond clear professional French.

## Brand Commitments

- **Name:** Attendancy
- **Language:** French-first across all user-facing screens and copy.

## Evidence on Hand

- Product vision and PRD: `docs/visions/overview.md`, `docs/product/PRD.md`
- Personal mode definition: `docs/references/personal/definition.md`
- Implemented teacher workflows: `apps/web/src/app/(app)/personal/[slug]/teacher/` and `apps/teacher/`
- **Absences (do not fabricate):** no public testimonials, customer case studies, benchmark figures, or press quotes on hand.

## Product Principles

1. **The planned session is the single source of truth** — all attendance and follow-up anchor to a real session.
2. **Immediate standalone utility for teachers** — an individual teacher can manage classes, courses, planning, and attendance without institutional setup.
3. **Verifiable, traceable records** — attendance facts and corrections remain trustworthy, auditable, and unambiguous.
4. **Clear and accessible everywhere** — French-first clarity, WCAG AA accessibility across all screens, and dependable behavior across browsers and mobile WebViews.

## Accessibility & Inclusion

- French-first interface (`lang="fr"`).
- Target **WCAG AA** accessibility compliance across all screens.
