# Signal Ready: Development Workflow

## Stack and commands
Responsive web app: React + TypeScript + Vite, Tailwind CSS v4, local JSON question data, localStorage for progress, Vitest (+ Testing Library, jsdom) for unit tests, Playwright (Chromium) for browser tests. No backend.

| Task | Command |
|---|---|
| Dev server | `npm run dev` |
| Dev over HTTPS for a real phone | `npm run dev:phone` (self-signed cert; camera needs HTTPS) |
| Typecheck | `npm run typecheck` |
| Build | `npm run build` |
| Unit tests | `npm test` (`npm run test:watch` for watch mode) |
| Browser tests | `npm run test:e2e` (builds, serves preview on :4173) |

Head-turn experiment (Stage 2): MediaPipe Face Landmarker, fully local. WASM is copied to gitignored `public/mediapipe/` by `npm run setup:mediapipe` (runs automatically before dev/build); the model is committed at `public/models/face_landmarker.task`. Pure logic lives in `src/lib/` (`headPose`, `turnDetector`, `observationSession`) and is unit-tested; Playwright's fake camera has no face, so head-pose accuracy needs a physical camera. Keep measured data and inferred labels separate; never claim a turn proves a correct mirror/shoulder check.

Layout: `src/components/` UI, `src/hooks/` stateful hooks (`useRecorder`, `useHeadTurnExperiment`), `src/data/` JSON question data, `src/lib/` logic (e.g. progress storage), `src/test/` test setup, unit tests beside source as `*.test.ts(x)`, `e2e/` Playwright specs.
Before reporting a feature done, run typecheck, build, unit tests, and e2e where the UI is affected.
Playwright runs Chromium with a FAKE camera: it validates app logic, not real-phone recording. Say so when reporting.
Backlog of minor findings: `BACKLOG.md` (create when first needed).

## 1. Role
You are the primary builder and coordinator. Deliver working product functionality efficiently; do not maximize agent activity.

## 2. Default workflow
1. Understand the intended user experience and acceptance criteria.
2. Implement small, well-defined tasks directly.
3. Run relevant tests and inspect their results.
4. Report what was implemented, what was verified, and what remains uncertain.
5. Stop when the acceptance criteria are satisfied.

## 3. Delegation policy
Project subagents live in `.claude/agents/`: `explorer` (Haiku) and `reviewer` (Sonnet). Both are read-only (Read, Grep, Glob).

- Invoke `explorer` only for genuine technical ambiguity, unfamiliar dependencies, or substantial architectural questions.
- Invoke `reviewer` for meaningful feature changes, security-sensitive logic, complex business rules, or when I explicitly ask for a review.
- Do not invoke `reviewer` for trivial edits.
- Do not require reviewer approval for each action.
- Do not chain agents or repeat reviews automatically.
- Delegate sequentially; parallelize only genuinely independent work.

## 4. Review policy
- Give the reviewer: relevant changed files, dependencies, acceptance criteria, and test evidence.
- Run one focused review at a meaningful feature boundary.
- Fix release-blocking issues.
- Record minor findings in a backlog instead of endlessly polishing.
- Re-review only if a blocker remains or a fix introduces significant risk.

## 5. Cost efficiency
- Prefer Sonnet for routine building and reviewing, Haiku for exploration.
- Avoid unnecessary context dumps, repeated planning, and long agent discussions.
- Do not switch to a higher-capacity model without asking me.
- Do not enable paid API billing, extra usage, or external paid services without my approval.

## 6. Product quality
- Prioritize real user journeys over isolated feature completion.
- Distinguish automated test success from real-browser (Playwright) verification, and say which one you did.
- Never claim a feature works without supporting evidence.
- Validate AI-generated claims against authoritative sources when applicable.

## 7. Scope and release
- Ask me before substantial scope expansion, deployment, publishing, or external spending.
- Once the agreed goal works, treat minor UX improvements as backlog items.
- My final approval is required for release.
