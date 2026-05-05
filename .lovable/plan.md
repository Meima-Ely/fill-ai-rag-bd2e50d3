## Problème

Quand un signataire reçoit l'email et clique sur le lien `/sign/:token`, le PDF ne s'affiche pas dans le navigateur (page blanche / blocage Chrome). Cause : `src/pages/Sign.tsx` utilise la balise `<object data=... type="application/pdf">`, que Chrome bloque pour les URLs cross-origin signées Supabase Storage (même cause que le bug déjà corrigé sur `/upload`).

Conséquence : le signataire ne peut pas relire le document avant de signer, ce qui casse tout le flux de signature à distance.

## Correction

### 1. `src/pages/Sign.tsx` — Visionneuse PDF robuste

Remplacer le bloc `<object>…<iframe>` par un `<iframe>` direct (même pattern que `Upload.tsx`) :

- `src` = `signed_url + "#view=FitH&toolbar=1"` pour un zoom adapté
- `sandbox="allow-same-origin allow-scripts allow-popups allow-forms"` pour la sécurité tout en permettant le rendu
- Hauteur responsive : `h-[60vh] md:h-[700px]`
- Bouton fallback **« Ouvrir dans un nouvel onglet ↗ »** (lien vers `signed_url`) pour les navigateurs où l'iframe PDF reste bloquée (mobile Chrome strict, certains AdBlock)
- Fallback texte si `signed_url` est `null` (déjà géré, conservé)

### 2. `supabase/functions/get-signature-request/index.ts` — URL signée plus longue

Actuellement la `signed_url` expire après **3600 s (1 h)**. Si le signataire ouvre l'email plusieurs heures plus tard puis recharge, l'iframe affiche une erreur 400. 

- Étendre la durée à **24 h** (`createSignedUrl(file_path, 86400)`), cohérent avec la durée de vie typique d'une demande de signature.

### 3. Vérification du flux email → signature

Aucun changement nécessaire dans `create-signature-request` ni `submit-signature` — la chaîne est déjà fonctionnelle :

```text
[create-signature-request] 
   → INSERT signature_requests (token, status=pending)
   → Resend email avec lien {origin}/sign/{token}

[Signataire clique le lien]
   → /sign/:token (Sign.tsx)
   → fetch get-signature-request?token=…
       → renvoie request + document.signed_url (PDF)
   → iframe affiche le PDF  ← CORRIGÉ
   → SignaturePad → signature_data (dataURL PNG)
   → submit-signature { token, signature_data }
       → UPDATE status=signed, signed_at, ip_address
       → email de confirmation
```

## Test dans le preview

1. Connecté en compte **Pro** (la création de demande est gated Pro), aller sur **Documents**, ouvrir un PDF, cliquer **Request signature**.
2. Renseigner un email de test que vous pouvez consulter, envoyer.
3. Ouvrir l'email reçu → cliquer **Review & sign**.
4. Vérifier que le PDF s'affiche dans l'iframe (plus de page bloquée Chrome). Si l'iframe reste vide, cliquer **Ouvrir dans un nouvel onglet ↗**.
5. Cliquer **Add signature**, dessiner ou taper la signature, **Adopt**, puis **Submit signature**.
6. Vérifier le badge **Signed** + l'email de confirmation reçu par le signataire.

## Fichiers modifiés

- `src/pages/Sign.tsx` (visionneuse PDF iframe + fallback)
- `supabase/functions/get-signature-request/index.ts` (TTL signed URL → 24 h)
