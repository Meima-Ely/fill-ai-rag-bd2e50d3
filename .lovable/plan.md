## Add "Save profile" button to Knowledge Base

### Change in `src/pages/Rag.tsx`

1. Remove the per-field `onBlur={updateProfileField(...)}` auto-save on the 13 standard profile inputs (lines ~526-530). Inputs continue updating local `profile` state via `onChange` only.
2. Add `saving` state and a `handleSaveProfile` function that upserts all 13 fields plus `field_updated_at` stamps in one call:
   ```ts
   await supabase.from("user_profiles").upsert({
     user_id: user.id,
     first_name, last_name, email, phone,
     address, city, postal_code, country,
     company, job_title, siret, tva_number, iban,
     field_updated_at: { ...stamps for changed keys },
     updated_at: new Date().toISOString(),
   });
   ```
   On success: `toast.success("Profile saved")` and refresh `field_updated_at` stamps so the "updated X ago" labels stay accurate.
3. Add a "Save profile" button at the bottom of the Profile card (after the Custom fields block, line ~575), right-aligned, with a loading spinner while `saving`.
4. Leave custom fields and `handleEnrich` flow as-is (they already persist on their own actions).

### Why
The current UX silently saves on blur, which is invisible to users. An explicit Save button gives clear feedback and batches all 13 fields into one upsert.

No schema, RLS, or backend changes required — `user_profiles` already supports authenticated user upserts.