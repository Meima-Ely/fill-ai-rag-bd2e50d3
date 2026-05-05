# Contributing to FillAI

Thanks for taking the time to contribute! This document explains how the project is organised and how to submit changes.

## Code of Conduct

Be respectful, constructive, and inclusive. Harassment of any kind is not tolerated. Report issues to **hello@braindcode.com**.

## Ways to Contribute

- 🐛 **Bug reports** — open an issue with reproduction steps, expected vs. actual behaviour, screenshots if UI-related.
- 💡 **Feature requests** — open an issue tagged `enhancement` and explain the use case.
- 🔧 **Code** — pick an issue, comment to claim it, then submit a PR.
- 📖 **Docs** — typo fixes and clarifications welcome at any time.

## Development Setup

See [Getting Started](./README.md#getting-started). TL;DR:

```bash
bun install
bun dev          # http://localhost:8080
bun test         # vitest
```

This project syncs bidirectionally with **Lovable** — pushing to `main` updates the Lovable preview, and changes made in Lovable push commits to GitHub. Use a feature branch to avoid conflicts.

## Branching Strategy

- `main` — protected, deployable at all times.
- `feat/<short-name>` — new features.
- `fix/<short-name>` — bug fixes.
- `chore/<short-name>` — refactor, deps, tooling.
- `docs/<short-name>` — docs only.

Squash-merge PRs into `main`.

## Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(workspace): add subscription card with portal link
fix(rag): handle empty embedding response
docs(readme): clarify Stripe sandbox setup
chore(deps): bump tailwind to 3.4.10
```

## Pull Request Checklist

- [ ] `bun test` passes
- [ ] `bun run build` succeeds
- [ ] `bun run lint` is clean
- [ ] New UI uses **semantic design tokens** — never hardcoded colors
- [ ] New tables include **RLS policies**
- [ ] New edge functions have **CORS headers** and **input validation** (Zod)
- [ ] Stripe-related functions have `verify_jwt = false` in `supabase/config.toml`
- [ ] `CHANGELOG.md` updated under `## [Unreleased]`
- [ ] Documentation updated (`docs/`, README, in-app `/docs/api` or `/docs/mcp` if applicable)

## Project Conventions

### Frontend

- React 18 + TypeScript 5, function components only.
- Tailwind 3 with semantic tokens (`bg-background`, `text-foreground`, …).
- shadcn/ui primitives — extend via variants, do not fork files unnecessarily.
- TanStack Query for server state, React Hook Form + Zod for forms.
- Pages in `src/pages/`, registered in `src/App.tsx`. Hooks prefixed `use…` in `src/hooks/`.
- Never edit `src/integrations/supabase/{client,types}.ts` — auto-generated.

### Backend (Edge Functions)

- One folder per function under `supabase/functions/<name>/`, code in `index.ts`.
- Always handle `OPTIONS` preflight + return `corsHeaders` on every response.
- Validate input with Zod, return `400` with structured errors.
- Use `createStripeClient(env)` from `_shared/stripe.ts` — never `new Stripe()`.
- Verify the caller's JWT via `supabase.auth.getUser(token)` for sensitive endpoints.
- Log errors with `console.error`; structured logs preferred.

### Database

- Make schema changes through migrations only (`supabase/migrations/`).
- Every user-data table needs RLS **enabled** + **policies**.
- Use `SECURITY DEFINER` helper functions to avoid recursive RLS (see `has_workspace_role`).
- Always set `search_path = public` on functions.

### Roles

User roles live in `workspace_members.role` and are checked via `has_workspace_role(_workspace_id, _user_id, _roles[])`. **Never store roles on the profile/users table** — privilege-escalation risk.

## Reporting Security Issues

Do **not** open a public issue. Email **security@braindcode.com**. We aim to respond within 48 h.

## License

By contributing you agree that your contributions are licensed under the project's proprietary license (© BraindCode).
