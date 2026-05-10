## Test results

I tested `generate-template` for all four types. All four returned 200, generated French content, and produced fillable PDFs. **Issues found:**

| Type | Title | Body fields | Problem |
|---|---|---|---|
| invoice | "Facture de Prestation de Services" | Nom Client, Adresse, N° Facture, Date émission, N° TVA | Signature labels wrong |
| letter | "Lettre de Recommandation Professionnelle" | Nom signataire, Poste, Entreprise, **"Date de début house"**, **"Date de fin house"** | Garbage AI date labels + wrong signature labels |
| nda | "Accord de Confidentialité Mutuel (NDA)" | Raison sociale 1, Raison sociale 2, Date d'effet, Objet | Only 1 signature pair for a *mutual* NDA + wrong labels |
| quote | "Devis - Refonte Site E-commerce..." | Nom signataire, Titre, Date acceptation | Wrong signature labels |

**Root cause:** `generate-template/index.ts` unconditionally appends two signature fields hardcoded as `"Signature Stagiaire"` and `"Cachet Entreprise"` (lines ~340-341). Those labels only make sense for an internship contract, not for invoice/letter/nda/quote.

The "Date de début house" / "Date de fin house" in the letter is an AI artifact (the user prompt mentions "stagiaire en marketing" so the model invented French/English mashup labels). Not a code bug — it would self-correct with a clearer prompt — so I'll leave the AI prompting as-is unless you want a stricter system prompt.

## Fix plan

Single file change: `supabase/functions/generate-template/index.ts`.

### 1. Replace hardcoded signature labels with per-type defaults

Replace this block:
```ts
tpl.fields.push({ label: "Signature Stagiaire", type: "signature" });
tpl.fields.push({ label: "Cachet Entreprise", type: "signature" });
```

With a small helper keyed on `template_type`:

| template_type | Signatures appended |
|---|---|
| `contract` (stage/intern detected) | "Signature Stagiaire", "Cachet Entreprise" *(unchanged)* |
| `contract` (other) | "Signature Partie 1", "Signature Partie 2" |
| `nda` | "Signature Partie 1", "Signature Partie 2" |
| `invoice` / `quote` | "Signature Client", "Cachet Entreprise" |
| `letter` | "Signature" (single) |
| anything else | "Signature", "Cachet" |

### 2. Update the `required` flag in the `document_fields` insert

Currently: `required: /signature stagiaire/i.test(f.label)`. Generalise to mark the **first** signature field as required (or any label matching `/^signature/i`), so non-stage docs still have a required signer signature.

### 3. Out of scope
- No DB schema changes.
- No changes to `mcp/index.ts`, `create-signature-request`, or `create_and_send_contract` — they pass through whatever fields `generate-template` returns, so once the labels are fixed the MCP tool works for all four types automatically.
- Not tightening the AI system prompt for the "Date de début house" artifact (out of scope of "fix what's broken in code").

### Verification
After deploy, re-run the same four `curl` tests and confirm:
- invoice/quote → ends with "Signature Client" + "Cachet Entreprise"
- nda → ends with "Signature Partie 1" + "Signature Partie 2"
- letter → ends with "Signature"
- contract (stage) → unchanged "Signature Stagiaire" + "Cachet Entreprise"
