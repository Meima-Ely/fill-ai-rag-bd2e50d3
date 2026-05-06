# Fix `drive-upload` silent failure

## Root cause

The `drive-upload` Edge Function builds a multipart/related body using **base64-encoded** PDF bytes with a `Content-Transfer-Encoding: base64` header:

```ts
const b64 = b64Encode(bytes);
const body =
  `--${boundary}\r\nContent-Type: application/json...\r\n\r\n${meta}\r\n` +
  `--${boundary}\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n--${boundary}--`;
```

Google Drive's `upload/drive/v3/files?uploadType=multipart` endpoint **does not honor `Content-Transfer-Encoding: base64`** — it treats the base64 string as the literal file body. The request returns HTTP 200 with a valid `file.id`, so the function reports success, but the resulting Drive file contains base64 text (or is rejected/orphaned), not the PDF. That's why the toast shows "Saved to Google Drive" but nothing usable appears.

A second issue: the function never logs anything. The recent edge logs for `drive-upload` show only boot/shutdown — we have no visibility into what Drive actually returns.

## Fix

Edit `supabase/functions/drive-upload/index.ts`:

1. **Build the multipart body as raw binary** by concatenating `Uint8Array` chunks (header text + raw PDF bytes + closing boundary) instead of a single string with base64. Drop the `Content-Transfer-Encoding: base64` line.
2. **Log every step**: folder lookup/create result, Drive upload status + response body on failure, and the final file metadata. Use `console.log`/`console.error` with a `[drive-upload]` prefix.
3. **Treat non-2xx and missing `file.id` as failure** — return `{ error, fallback: true }` with status 502 so the frontend toast surfaces a real error instead of "Saved to Google Drive".
4. **Verify the gateway path**. Keep `https://connector-gateway.lovable.dev/google_drive/upload/drive/v3/files?uploadType=multipart` (matches the documented gateway pattern), but log the response status to confirm the gateway forwards correctly.
5. **Sanity-check `document_path`**: log it, and return a clear 404 if `supa.storage.from("documents").download(document_path)` returns no blob (already handled, just add log).

## Technical sketch

```ts
// Build raw multipart body
const enc = new TextEncoder();
const head = enc.encode(
  `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
  `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
);
const tail = enc.encode(`\r\n--${boundary}--`);
const body = new Uint8Array(head.length + bytes.length + tail.length);
body.set(head, 0);
body.set(bytes, head.length);
body.set(tail, head.length + bytes.length);

const up = await fetch(UPLOAD, {
  method: "POST",
  headers: { ...headers, "Content-Type": `multipart/related; boundary=${boundary}` },
  body,
});
const text = await up.text();
console.log("[drive-upload] drive response", up.status, text.slice(0, 500));
let file: any;
try { file = JSON.parse(text); } catch { file = { raw: text }; }
if (!up.ok || !file?.id) {
  return j({ error: file?.error?.message || `Drive upload failed (${up.status})`, fallback: true }, 502);
}
```

Also add `console.log("[drive-upload] start", { document_path, name, folder_name })` at the top and log the folder id resolved.

## Verification steps

1. Deploy the edge function (automatic).
2. From the Export step, click **Save to Drive** on a real document.
3. Check `supabase--edge_function_logs` for `drive-upload` — confirm new `[drive-upload]` lines appear with Drive's actual response.
4. Open Google Drive → `FillAI` folder → confirm the PDF opens correctly (not base64 text).
5. If Drive returns an auth error, surface it via the new error path so the frontend shows a real toast.

## Files to change

- `supabase/functions/drive-upload/index.ts` — multipart fix + logging + strict error handling.

No frontend changes needed; `Upload.tsx` already handles `data.error`.
