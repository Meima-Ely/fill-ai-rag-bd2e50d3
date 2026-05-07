## Findings

- `notify.startupforge.fr` is **verified** in Lovable Emails. SPF, DKIM and DMARC for that subdomain are managed automatically by Lovable (via the NS delegation to `ns3.lovable.cloud` / `ns4.lovable.cloud`) — they are correct by construction. You cannot edit them at your registrar.
- `email_send_log` shows `pending → sent` with no errors, which means Lovable's upstream (Mailgun) accepted the message. Gmail then silently dropped it (not inbox, not spam, not promotions). With a brand-new sending subdomain and zero reputation, Gmail can do exactly that — it accepts the SMTP transaction and discards the message.
- This is a **reputation/warm-up problem**, not a code or DNS misconfiguration. No amount of Edge Function changes will fix it.

## 1. How to test deliverability today (no 2–4 week wait)

Send a test signature request to:
- **mail-tester.com** (gives a unique address, returns a 0–10 score with SPF/DKIM/DMARC/spam analysis in ~1 min)
- **GlockApps** (shows actual inbox vs spam vs missing across Gmail, Outlook, Yahoo)
- A personal Gmail you control + check **All Mail** and **Postmaster Tools** (`postmaster.google.com`) after adding `startupforge.fr`

If mail-tester scores ≥ 9/10 but Gmail still drops it → it's pure reputation, only fix is a warmed-up sender.

## 2. Fastest fix to land in Gmail right now

Switch the signature-request email path to **Resend on a different subdomain** (e.g. `send.startupforge.fr` or root `startupforge.fr`). Lovable's NS delegation owns `notify.startupforge.fr` and Resend cannot verify DNS there, so we must use a different host.

Resend's shared IPs already have strong Gmail reputation, so a freshly verified domain typically inboxes immediately.

Keep Lovable Emails enabled for **auth emails** (password reset, magic link) on `notify.startupforge.fr` — no conflict, different subdomains.

## 3. Implementation plan (once you approve)

### a. Add Resend
1. Connect the Resend connector (`standard_connectors--connect` with `resend`).
2. You verify `send.startupforge.fr` (or root `startupforge.fr`) in the Resend dashboard by adding the SPF/DKIM/DMARC records they provide at your registrar. **Do not use `notify.*`** — that subdomain is delegated to Lovable.

### b. Route signature-request emails through Resend
Update `supabase/functions/create-signature-request/index.ts` so that, after inserting the `signature_requests` row, instead of calling `send-transactional-email`, it calls Resend via the Lovable connector gateway:

```
POST https://connector-gateway.lovable.dev/resend/emails
Authorization: Bearer ${LOVABLE_API_KEY}
X-Connection-Api-Key: ${RESEND_API_KEY}
{
  from: "FillAI <noreply@send.startupforge.fr>",
  to: [signer_email],
  subject: `Signature requested: ${doc.name}`,
  html: <rendered template>
}
```

Render the same React Email template (`signature-request.tsx`) inline in the function with `@react-email/components` `renderAsync`, so the email looks identical.

Log the Resend `data.id` to console and return it in the response as `email_log_id` for tracking. Continue inserting a row in `email_send_log` (status `sent` with the Resend message ID) so the UI's tracking stays consistent.

### c. Leave the rest alone
- Do NOT disable Lovable Emails.
- Do NOT touch `notify.startupforge.fr` NS records.
- Auth emails keep flowing through Lovable Emails.

### d. Verify
1. Send one signature request to a Gmail address you control.
2. Confirm it arrives in **Inbox** within seconds.
3. Send to mail-tester.com and confirm score ≥ 9/10.

## 4. Parallel long-term hygiene (optional)

- Sign up for **Google Postmaster Tools** with `startupforge.fr` to monitor reputation.
- Ask early recipients to reply or mark as "Not spam" — strongest positive signal to Gmail.
- Send a low volume (a few/day) for the first week before scaling up.

## What this plan does NOT do

- It does not "fix" `notify.startupforge.fr` reputation — that only improves with time and volume. We're sidestepping it by sending from a Resend-verified host instead.
- It does not change auth emails. Those keep working as-is on Lovable Emails.

## Decision needed before implementing

- Confirm you want to proceed with **Resend on `send.startupforge.fr`** (recommended) — or specify a different sender host (e.g. root `startupforge.fr`, or `mail.startupforge.fr`).
- Confirm you can add the DNS records Resend will give you at your registrar.