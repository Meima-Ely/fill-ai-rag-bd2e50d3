# Fix: Signature request email not received

## Diagnosis

The send pipeline is healthy:
- `email_send_log` shows all recent signature-request sends transitioning `pending` → `sent` with no errors.
- `process-email-queue` cron is active (every 5s).
- Recipient is not suppressed.

The email is being accepted by Lovable's email infrastructure and reported as delivered. The problem is **inbox placement at Gmail**, not the function. Adding more diagnostics to the function will not reveal a new failure — there isn't one in our system.

## Steps

### 1. User-side checks (do this first — likely resolves it)
Ask the user to:
- Check the recipient's **Spam** and **Promotions** tabs in Gmail for `elymeima9@gmail.com`.
- Search Gmail for `from:notify.startupforge.fr`.
- Verify the domain status in **Cloud → Emails → Manage Domains** is fully `active` (not still `awaiting_dns` or `active_provisioning`). Even though sends are accepted, DKIM/SPF must be fully propagated for Gmail to trust them.

### 2. Improve `create-signature-request` per the request
Even though the function isn't the root cause, we'll do exactly what was asked:
- Add `console.log` lines that print the recipient email and sign URL before invoking `send-transactional-email`.
- After the send call, query the `email_send_log` row by `message_id` and return its `id` (`email_log_id`) in the JSON response so the user can correlate sends from the UI.
- Redeploy `create-signature-request`.

### 3. Improve sender reputation (medium-term)
If spam-folder placement is confirmed, recommend:
- Asking initial recipients to mark the message as "Not spam" / move to inbox.
- Sending a few low-volume test emails to warm up the subdomain.
- Verifying DMARC alignment in Cloud → Emails.

## Code change preview

`supabase/functions/create-signature-request/index.ts`:
- Log `signer_email` and `signUrl` before fetch to `send-transactional-email`.
- After a successful send, look up `email_send_log` by the idempotency-derived `message_id` (or fall back to `recipient_email + template_name` ordered by `created_at desc`) and include `email_log_id` in the response.
- Response shape becomes `{ ok, request, sign_url, email_log_id, email_warning }`.

## What this will NOT fix
The deliverability issue itself. If the email is in spam, only inbox-folder action by the recipient + sender warm-up over time will move future sends to the primary inbox.
