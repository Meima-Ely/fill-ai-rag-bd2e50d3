## AI Document Template Creator

A new **Create** page where the user describes a document in plain language ("NDA between Acme and a freelancer", "Invoice for $1,200 web design", "Offer letter for a designer"), and the AI generates a fillable PDF with form fields. The user picks recipients, sends it by email, and recipients fill + sign + download — all through the existing signature flow (no Word required).

### User flow

```text
Create page
  ├─ 1. Pick template type (Contract / NDA / Invoice / Letter / Custom)
  ├─ 2. Describe the document + key details (parties, amounts, dates)
  ├─ 3. AI generates → preview fillable PDF (with detected fields listed)
  ├─ 4. Edit field labels if needed, add recipient email(s)
  └─ 5. Send → recipient gets email → fills & signs at /sign/:token → downloads
```

### What to build

**1. New page `src/pages/Create.tsx`** (route `/create`, added to `App.tsx` inside `AppLayout`)
- Template-type chips (Contract, NDA, Invoice, Letter, Custom)
- Textarea: "Describe your document"
- Optional structured inputs (party names, amounts, dates) — collapsible
- "Generate" button → calls new edge function, shows loading state
- Preview panel: embedded PDF + list of detected fields (label + type)
- Recipient email input + optional message
- "Send for signature" button → reuses `create-signature-request`

**2. Sidebar entry** in `src/components/AppSidebar.tsx`
- Add `{ title: "Create", url: "/create", icon: Wand2 }` to `mainItems` (above "Upload & Fill")

**3. New edge function `supabase/functions/generate-template/index.ts`**
- Auth required (verify JWT, check quota via existing `check_document_quota` RPC)
- Body: `{ template_type, prompt, details? }`
- Calls Lovable AI Gateway (`google/gemini-3-flash-preview`) with **tool calling** to return structured JSON:
  ```ts
  { title, sections: [{heading, body}], fields: [{label, type: "text"|"date"|"signature", placeholder}] }
  ```
- Renders PDF with `pdf-lib`:
  - Title + sections drawn as flowing text
  - For each `field`, draws a label + creates a real **AcroForm widget** (`form.createTextField` / `createSignature` placeholder rectangle) so existing `analyze-document` / `fill-document` / signing flow works unchanged
- Uploads to `documents` bucket at `templates/{user_id}/{document_id}.pdf`
- Inserts row into `documents` (status `analyzed`, mime `application/pdf`)
- Inserts rows into `document_fields` for each generated field
- Returns `{ document_id, file_path, signed_url, fields }`

**4. Reuse existing pieces — no changes needed**
- `create-signature-request` edge function → emails recipient
- `/sign/:token` page → recipient fills fields + signs
- `submit-signature` → stores final signed PDF
- Recipient downloads from the signing page after submission

### Technical details

- **AI call**: structured output via tool calling (per `<connecting-to-ai-models>` guide). Handle 429/402 with toast errors.
- **PDF generation**: `pdf-lib` with `StandardFonts.Helvetica`. Use `form.createTextField(name)` and `addToPage(page, {x,y,width,height})` so widgets are real AcroForm fields — guarantees `fill-document` can fill them and the signing UI can place inputs over them.
- **Field naming**: `field_${index}` for AcroForm name; human label stored in `document_fields.field_name` and `acro_field_name` set so the existing matcher works.
- **DB**: no schema changes. Uses existing `documents`, `document_fields`, `signature_requests` tables.
- **Quota**: call `increment_document_usage` on success, same as upload flow.
- **Storage path**: `templates/{user_id}/{uuid}.pdf` inside the existing `documents` bucket (RLS already covers user-scoped paths).
- **No new secrets**: uses `LOVABLE_API_KEY` (already configured).

### Files touched

- NEW `src/pages/Create.tsx`
- EDIT `src/App.tsx` (route)
- EDIT `src/components/AppSidebar.tsx` (nav item)
- NEW `supabase/functions/generate-template/index.ts`
- EDIT `docs/EDGE_FUNCTIONS.md` (document the new function)

### Out of scope

- Saving reusable template library (one-off generation only for v1)
- Multi-recipient parallel signing (single recipient per send, can resend)
- DOCX export (PDF only, since recipients fill & sign online)
