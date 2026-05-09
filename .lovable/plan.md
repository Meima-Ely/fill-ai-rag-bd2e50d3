## Update signature link base URL

In `supabase/functions/create-signature-request/index.ts`, replace:

```ts
const APP_URL = "https://preview--fill-ai-rag.lovable.app";
```

with:

```ts
const APP_URL = "https://fill-ai-rag.lovable.app";
```

So `signUrl` becomes `https://fill-ai-rag.lovable.app/sign/<token>`.

No other files reference the preview URL for signature links. Out of scope: other edge functions, email templates, frontend.