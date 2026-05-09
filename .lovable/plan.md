## Findings

- `supabase/functions/create-signature-request/index.ts` already hardcodes `APP_URL = "https://fill-ai-rag.lovable.app"` (line 93) and never reads `app_url` from the request body, so the sign URL is correct. Recent edge logs confirm: `Sign URL: https://fill-ai-rag.lovable.app/sign/...`.
- However, the frontend (`src/pages/Create.tsx` and `src/components/SignatureRequests.tsx`) still sends `app_url: window.location.origin` in the invoke body. It is currently ignored by `create-signature-request`, but it's misleading and could be re-introduced.
- `supabase/functions/resend-signature/index.ts` DOES use `app_url || origin` to build the sign URL (line 48–49). When the frontend is on `preview--fill-ai-rag.lovable.app`, reminder emails will contain the preview URL. This is the real remaining bug.

## Plan

1. **Fix `resend-signature`**: hardcode the same published base URL.
   - Replace lines 38, 48 so `baseUrl = "https://fill-ai-rag.lovable.app"` and remove reliance on `app_url` / `origin`.
2. **Clean up frontend invoke calls** (cosmetic, prevents confusion):
   - `src/pages/Create.tsx` (line 88): remove `app_url` from the `create-signature-request` body.
   - `src/components/SignatureRequests.tsx` (line 66): remove `app_url` from the `create-signature-request` body.
   - `src/components/SignatureRequests.tsx` (line 85): remove `app_url` from the `resend-signature` body.
3. Leave `create-signature-request` as-is (already correct).

No DB or template changes needed.
