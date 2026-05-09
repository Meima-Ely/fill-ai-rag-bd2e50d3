# Fix duplicate fields on /sign/:token

## Root cause

`document_fields` contains two sets of rows for templated documents:

- 8 rows with proper labels (`Nom du stagiaire`, `Date de début`, …) inserted by `generate-template` with `source = 'ai_template'` and `acro_field_name = field_0…field_7`.
- 8 rows with generic names (`field_0`, `field_1`, …) inserted later by `analyze-document` when the **MCP agent** calls it (`supabase/functions/mcp/index.ts:103`). The AcroForm widgets were created by `generate-template` with internal names `field_${i}`, so analyze-document re-imports them as new rows.

The signing page (`get-signature-request` → `Sign.tsx`) lists every row in `document_fields`, so the user sees both sets.

Confirmed in DB for `document_id = ac9d0853…`: 8 `ai_template` rows at 13:30, then 8 generic rows at 13:36.

## Fix

Make `analyze-document` idempotent: if the document already has `document_fields` rows, don't insert a second set.

### Edit `supabase/functions/analyze-document/index.ts`

Before the AcroForm fast-path insert (around line 178) **and** before the Gemini fallback insert (around line 315), query existing rows:

```ts
const { count: existingCount } = await supabase
  .from("document_fields")
  .select("id", { count: "exact", head: true })
  .eq("document_id", document_id);

if ((existingCount ?? 0) > 0) {
  // Document already analyzed (e.g. created via generate-template).
  // Don't duplicate fields — the existing labels are authoritative.
  await supabase
    .from("documents")
    .update({ status: "ready", pages: pdfPageCount })
    .eq("id", document_id);
  return new Response(
    JSON.stringify({ success: true, pages: pdfPageCount, fields_count: existingCount, source: "existing" }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}
```

### One-time cleanup

Delete the orphan generic rows already in the DB:

```sql
DELETE FROM document_fields
WHERE field_name ~ '^field_\d+$'
  AND source IS NULL
  AND document_id IN (
    SELECT document_id FROM document_fields
    WHERE source = 'ai_template'
  );
```

Run as a migration so existing stage contracts immediately render correctly.

## Out of scope

- No UI changes in `Sign.tsx`.
- No changes to `generate-template`, `fill-document`, `create-signature-request`, or `mcp`.

## Verification

1. Open the existing stage contract `/sign/<token>` — only 8 properly-labeled fields appear.
2. Trigger MCP `analyze_document` again on the same doc — response says `source: "existing"`, no new rows.
3. Upload a fresh flat PDF (no templating) — analyze-document still inserts fields normally (first run).
