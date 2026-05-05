# FillAI v2 — Application Scaffold

Based on the BraindCode CDC, this plan sets up the foundation of FillAI v2 (the document auto-fill platform): design system, navigation shell, all page routes as empty shells, and the dependencies needed for upcoming work (PDF rendering, signing, drag-and-drop, charts, forms, Supabase).

## Design System

- **Palette** (HSL tokens in `index.css`):
  - Background dark navy `#0F1A23`, primary blue `#0070e8`, accent orange `#FFA500`
  - Light + dark variants, dark mode default
- **Typography**: DM Sans from Google Fonts, applied as base font
- **Radius**: `--radius: 0.75rem`
- **Shadow utility**: custom `shadow-glow` = `0 4px 24px rgba(0,112,232,0.12)`
- **Theme toggle**: button in top header (sun/moon, persists to localStorage)

## App Shell

- `SidebarProvider` layout with collapsible left sidebar (icon mini-mode) + header bar containing `SidebarTrigger`, breadcrumb, theme toggle
- Sidebar menu:
  - Dashboard
  - Upload & Fill
  - Documents
  - Knowledge Base
  - Settings (collapsible group: Workspace, Brand, Team)
- Active route highlighted via `NavLink` + `useLocation`
- Logo/brand block at top of sidebar ("FillAI v2" with orange accent dot)

## Pages (route + breadcrumb + placeholder content)

| Route | Page | Placeholder content |
|---|---|---|
| `/` | Dashboard | 4 metric cards (Documents filled, Time saved, Avg fill rate, Active members), recent documents table skeleton |
| `/upload` | Upload & Fill | Dropzone area shell + 3-step indicator (Upload → Detect → Sign & Send) |
| `/documents` | Document History | Table skeleton with filters (status, date range, search) |
| `/rag` | Knowledge Base | Two-tab shell (Company RAG / Personal Profile) + "Add source" CTA |
| `/workspace` | Workspace Settings | Form skeleton (name, locale, timezone, members count) |
| `/brand` | Brand Configuration | Brand color pickers, logo upload zone, email signature preview placeholder |
| `/team` | Team Management | Members table + Invite button |

All pages share a `PageLayout` wrapper rendering breadcrumb + title.

## Dependencies to install

`react-pdf`, `pdf-lib`, `@supabase/supabase-js`, `react-dropzone`, `framer-motion`, `recharts`, `react-hook-form`, `zod`

## Configuration files

- `src/lib/supabaseClient.ts` — Supabase client initialized from `import.meta.env.VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`
- `src/types.ts` — TypeScript interfaces matching CDC data model:
  - `Workspace`, `WorkspaceMember`, `User`, `Role` (`owner`|`admin`|`editor`|`viewer`)
  - `Document`, `DocumentStatus`, `DocumentField`, `FieldType`
  - `RagSource`, `RagChunk`, `Profile` (personal RAG)
  - `Signature`, `SignatureRequest`, `SignatureToken`
  - `BrandConfig`, `EmailTemplate`
  - `Connector`, `ConnectorType` (`gmail`|`drive`|`notion`|`word`|`whatsapp`)
  - `AuditLogEntry`

## Technical notes

- `darkMode: ["class"]` already in tailwind config — set `<html class="dark">` by default via small init script in `main.tsx`
- Tailwind extended with `boxShadow.glow`, `fontFamily.sans = ['DM Sans', ...]`
- DM Sans loaded via `<link>` in `index.html`
- No backend wiring yet — Supabase env vars will warn (not throw) if missing
- Out of scope (later prompts): actual PDF detection, RAG ingestion, signature flow, connectors, edge functions

After approval I'll implement everything above; the rest of the FillAI v2 features (Epics 1–N from the CDC) will be delivered in follow-up prompts.
