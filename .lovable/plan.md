## Goal
Make the company stamp render inside the "Cachet Entreprise" field, and add diagnostics to confirm the brand config and matching logic.

## Changes (single file: `supabase/functions/submit-signature/index.ts`)

### 1. Update regex in `applyCompanyStamp`
Replace:
```ts
const isCompanyField = (name: string) => {
  const n = (name || "").toLowerCase();
  return /signature/.test(n) && /(entreprise|company|société|societe)/.test(n);
};
```
with:
```ts
const isCompanyField = (name: string) => {
  const n = (name || "").toLowerCase();
  return /(signature|cachet|tampon|stamp)/.test(n) && /(entreprise|company|société|societe)/.test(n);
};
```

### 2. Add diagnostic logs in `applyCompanyStamp`
- Log incoming brand: `console.log("[submit-signature] brand stamp config:", JSON.stringify(brand?.stamp))`
- Log enabled flag: `console.log("[submit-signature] stamp enabled?", !!brand?.stamp?.enabled)`
- Log every form field name being tested + match result:
  ```ts
  console.log("[submit-signature] checking field for stamp:", acroName,
    "defName:", def?.field_name, "matchByDef:", matchByDef, "matchByAcro:", matchByAcro);
  ```
- Keep the existing "company stamp drawn on N field(s)" summary log.

### 3. Add diagnostic log where brand_config is fetched (in `Deno.serve` handler)
After loading workspace:
```ts
console.log("[submit-signature] brand_config loaded:",
  ws ? "yes" : "no", "stamp.enabled:", !!brandConfig?.stamp?.enabled);
```

## Out of scope
No DB / UI changes. Only the edge function is touched. The function auto-redeploys.