## Problem

`create-signature-request` logs show:
```
[create-signature-request] Email send failed: Edge Function returned a non-2xx status code
```
but `send-transactional-email` has **zero logs** — meaning the function either isn't deployed or boots/fails before logging. `process-email-queue` also has no logs, so even if a message were enqueued, nothing would drain it.

## Root causes (likely combined)

1. **`send-transactional-email` not actually reachable / deployed.** No boot or invocation logs at all. The invoke from `create-signature-request` returns non-2xx immediately.
2. **No queue processing.** `process-email-queue` has never run — even successfully enqueued emails would sit forever. The cron job + service-role vault secret may not be provisioned (this is a known issue when infra setup didn't complete).
3. **Possible `verify_jwt = true` mismatch.** `send-transactional-email` is configured with `verify_jwt = true`. When invoked from another Edge Function via `supabase.functions.invoke`, the service-role key is sent as the bearer token, which should pass — but if the call is being made with the user's auth client by mistake, or token forwarding is off, it 401s. Need to confirm the invoke path uses the service-role client.

## Fix plan

1. **Re-run email infrastructure setup** (idempotent) to ensure:
   - pgmq queues, RPCs, tables exist
   - `process-email-queue` cron job is scheduled
   - vault secret `email_queue_service_role_key` is fresh
2. **Redeploy** `send-transactional-email`, `process-email-queue`, `handle-email-unsubscribe`, `handle-email-suppression`, and `create-signature-request`.
3. **Harden `create-signature-request`'s invoke**: explicitly pass the service-role bearer in `headers` when calling `send-transactional-email`, and on failure, log the actual response body (not just the generic error) so future failures are diagnosable.
4. **Verify** by triggering a signature request and tailing logs for all three functions + checking `email_send_log` for the row's status (`pending` → `sent`).
5. If `email_send_log` stays at `pending`, confirm the cron job exists in `cron.job` and the vault secret is populated; if missing, infra setup is the fix.

## What you'll see after

- `send-transactional-email` logs showing "Transactional email enqueued"
- `process-email-queue` logs showing the dispatcher running every 5s
- An `email_send_log` row transitioning to `sent`
- Email arrives at the recipient
