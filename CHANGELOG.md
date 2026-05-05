# Changelog

All notable changes to FillAI are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Comprehensive GitHub documentation: README, CONTRIBUTING, CHANGELOG, SECURITY, LICENSE.
- `docs/` folder with Cahier des Charges (FR), Architecture, Database, Edge Functions, API, MCP, Payments, Security, Deployment.
- `.github/` issue + PR templates and CI workflow.

## [0.4.0] — 2026-05-05

### Added
- Stripe subscriptions (Pro plan @ 29 €/mo) with embedded checkout and full compliance handling.
- `subscriptions` table mirrored from Stripe webhooks.
- Subscription card on `/workspace` with renew, cancel, invoice history, and re-subscribe actions.
- `useSubscription` hook with realtime updates.
- `CheckoutReturn` page (`/checkout/return`).
- `PaymentTestModeBanner` shown in sandbox mode.

## [0.3.0] — 2026-05-05

### Added
- MCP (Model Context Protocol) server endpoint (`supabase/functions/mcp`).
- Per-workspace MCP token management UI.
- `/docs/mcp` documentation page.

### Fixed
- Documents not being saved to the `documents` table after upload.

## [0.2.0] — 2026-05-04

### Added
- Workspaces, workspace members, invitations, role-based access (owner/admin/member).
- Brand identity page with logo + signature.
- Connectors page (Gmail, Drive, Notion, Slack, HubSpot, Airtable).
- REST API documentation page (`/docs/api`).
- Public signing flow (`/sign/:token`) with audit log.

## [0.1.0] — 2026-05-03

### Added
- Initial release: PDF upload, AI field detection, RAG-based auto-fill, e-signature, branded email.
- Landing page, authentication (email/password + Google), dashboard.
