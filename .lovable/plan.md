# French signature request email template

Update `supabase/functions/_shared/transactional-email-templates/signature-request.tsx` to be fully in French with BraindCode branding.

## Changes

**File:** `supabase/functions/_shared/transactional-email-templates/signature-request.tsx`

1. **Site name**: Change `SITE_NAME` from `'FillAI'` to `'BraindCode'`.
2. **Preview text** (FR): `"{senderName} vous demande de signer {documentName}"`
3. **Greeting**: `"Bonjour {Capitalized(signerName)},"` — capitalize first letter of the signer's name.
4. **Body message** (FR, professional):
   > **{senderName}** vous a transmis le document **« {documentName} »** pour signature électronique. Merci de prendre quelques instants pour le consulter et le signer en cliquant sur le bouton ci-dessous.
5. **Optional message block**: keep the quoted personal message if provided, with a small French intro `"Message de l'expéditeur :"`.
6. **CTA button**: `"Signer le document"`
7. **Fallback link line** (FR): `"Ou copiez ce lien dans votre navigateur :"`
8. **Closing**: `"Cordialement,"` then on a new line `"L'équipe BraindCode"`.
9. **Subject** (FR): `"Demande de signature : {documentName}"`
10. **previewData**: French sample (`signerName: 'Marie Dupont'`, `senderName: 'Jean Martin'`, `documentName: 'Contrat de stage'`, `message: 'Merci de signer avant vendredi.'`).
11. **`<Html lang="fr">`** instead of `"en"`.

Also update `RESEND_FROM` in `supabase/functions/create-signature-request/index.ts` from `"FillAI <noreply@startupforge.fr>"` → `"BraindCode <noreply@startupforge.fr>"` so the From name matches the email body branding.

## Helper

Add a tiny `capitalize(name)` helper inside the template file that uppercases the first letter of each word (so `"marie dupont"` → `"Marie Dupont"`), used only on `signerName` in the greeting.

## Out of scope

- No changes to send logic, queue, or `submit-signature`.
- No changes to other templates.
- No DB or schema changes.

## Verification

After edit, redeploy `create-signature-request` (it imports the template directly). Send a test signature request and confirm the inbox shows: French subject, "Bonjour Marie," greeting, "Signer le document" button, and "Cordialement, L'équipe BraindCode" signature.
