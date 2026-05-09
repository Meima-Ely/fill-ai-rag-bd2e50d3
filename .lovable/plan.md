## Problem

When `fill_document` is called from the MCP agent (n8n), the document remains at `0 fields_filled`. Two root causes:

1. **MCP wrapper sends only `{ document_id }`** to `fill-document` — no `field_values`. The current function returns `400 "document_id et field_values sont requis"` (or, if a value object is passed, fills nothing because there's nothing to map). The MCP tool description promises auto-fill from "user profile + RAG memory", but no code does that.
2. **Filled values are never written to `document_fields.value`**. Even when the UI submits values, only the PDF artifact and the `documents.fields_filled` counter are persisted. The per-field values are lost, so any later read of `document_fields` still shows `value = NULL`.

## Plan

### A. Auto-fill mode in `supabase/functions/fill-document/index.ts`

When `field_values` is missing or empty, build it server-side before running the existing AcroForm/overlay/summary pipeline:

1. Load `document_fields` rows for the document.
2. Load `user_profiles` row for `userId`.
3. For each detected field, try in order:
   - `matchProfileValue(field_name, profile)` (port the helper from `suggest-field-value/index.ts` into `_shared/auth.ts`-adjacent shared module, or inline it).
   - Fallback: a single `rag_chunks` lookup per unresolved field — `select content from rag_chunks where user_id = $1 order by created_at desc limit 20`, then ask Lovable AI Gateway (`google/gemini-2.5-flash`) once with all unresolved field names + the chunks to extract a `{ field_name: value }` map. (One AI call total, not per field.)
4. Merge the resulting map into `field_values` and continue with the existing fill pipeline unchanged.
5. Relax the 400 guard: only require `document_id`; allow `field_values` to be missing.

### B. Persist values to `document_fields.value`

After the fill pipeline computes the final value map (whether AcroForm match, widget overlay, or summary), upsert each `(document_id, field_name) → value` back into `document_fields.value` using the service-role client. This makes the data visible to the UI and to subsequent `analyze`/`fill` cycles.

### C. Keep existing behaviour intact

- UI calls that already pass `field_values` keep working unchanged (auto-fill block is skipped when caller-provided map is non-empty).
- `fields_filled` count and `status = 'filled'` update logic stays as-is.
- MCP path already uses `resolveCallerUser` + service role, no auth change needed.

### Verification

1. Redeploy `fill-document`.
2. From n8n, call MCP `fill_document` with only `{ document_id }` for a document analyzed with AcroForm fields.
3. Expect: response with `fields_filled > 0`, `documents.fields_filled` updated, and `document_fields.value` populated for matched fields.
4. UI regression: open an existing document, fill manually, save → values still persist and the filled PDF still downloads.

### Out of scope

- Changing the MCP tool surface (no new arguments).
- Re-analyzing documents.
- Improving RAG retrieval quality beyond the single-shot extraction call.