## Fix "Emails sent" counter on Dashboard

### Change
In `src/pages/Dashboard.tsx`:

1. Add a fourth query to the `Promise.all` block (line ~30) that counts signature requests created in the last 30 days:
   ```ts
   supabase
     .from("signature_requests")
     .select("*", { count: "exact", head: true })
     .gte("created_at", since)
   ```
2. Destructure the new `count` (e.g. `emailsCount`) alongside the existing results.
3. Replace `setEmails(0)` (line 39) with `setEmails(emailsCount || 0)`.

### Why this works
- `signature_requests` has RLS scoped to `owner_id = auth.uid()`, so the count is automatically per-user.
- Each signature request triggers exactly one email send (`create-signature-request` edge function), so row count = emails sent.
- `email_send_log` is locked to `service_role` and can't be queried from the browser.

No schema, RLS, or backend changes required.