import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Loader2, CheckCircle2, AlertCircle, FileText, Pen, Download, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SignaturePad } from "@/components/SignaturePad";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface SigField {
  id: string;
  field_name: string;
  field_type: string;
  required: boolean;
  value: string | null;
  page_number: number;
  acro_field_name: string | null;
}

interface SigData {
  request: {
    id: string; signer_name: string; signer_email: string;
    status: string; message: string | null; expires_at: string;
    signature_data: string | null;
    signed_pdf_url?: string | null;
  };
  document: { name: string; mime_type: string; signed_url: string | null };
  fields: SigField[];
}

export default function Sign() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<SigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);
  const [step, setStep] = useState<"fill" | "sign">("sign");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [authedUserId, setAuthedUserId] = useState<string | null>(null);
  const [hasSavedSignature, setHasSavedSignature] = useState(false);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/get-signature-request?token=${token}`;
        const r = await fetch(url, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Échec du chargement");
        setData(j);
        if (j.request.signature_data) setSignatureUrl(j.request.signature_data);
        if (j.request.signed_pdf_url) setSignedPdfUrl(j.request.signed_pdf_url);
        const fields: SigField[] = j.fields ?? [];
        const initial: Record<string, string> = {};
        for (const f of fields) initial[f.id] = f.value ?? "";
        setFieldValues(initial);
        if (fields.length > 0 && j.request.status !== "signed") setStep("fill");
        else setStep("sign");

        // Try to load saved signature for authenticated visitor
        const { data: u } = await supabase.auth.getUser();
        if (u.user && j.request.status !== "signed") {
          setAuthedUserId(u.user.id);
          const { data: sig } = await supabase
            .from("user_signatures")
            .select("data_url")
            .eq("user_id", u.user.id)
            .eq("is_default", true)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (sig?.data_url && !j.request.signature_data) {
            setSignatureUrl(sig.data_url);
            setHasSavedSignature(true);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const fields = data?.fields ?? [];
  const missingRequired = useMemo(
    () => fields.filter((f) => f.required && !(fieldValues[f.id] ?? "").trim()),
    [fields, fieldValues],
  );

  const handleSubmit = async () => {
    if (!signatureUrl || !token) return;
    setSubmitting(true);
    try {
      const { data: resp, error } = await supabase.functions.invoke("submit-signature", {
        body: { token, signature_data: signatureUrl, field_values: fieldValues },
      });
      if (error) throw error;
      if (resp?.signed_pdf_url) setSignedPdfUrl(resp.signed_pdf_url);
      toast.success("Signature envoyée");
      setData((d) => d ? { ...d, request: { ...d.request, status: "signed" } } : d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md">
          <CardContent className="space-y-2 p-8 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Chargement impossible</h2>
            <p className="text-sm text-muted-foreground">{error ?? "Introuvable"}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { request, document: doc } = data;
  const isSigned = request.status === "signed";
  const isExpired = request.status === "expired";
  const hasFields = fields.length > 0;

  const renderFieldInput = (f: SigField) => {
    const val = fieldValues[f.id] ?? "";
    const set = (v: string) => setFieldValues((p) => ({ ...p, [f.id]: v }));
    const type = (f.field_type || "text").toLowerCase();
    if (type === "checkbox") {
      const checked = val === "true" || val === "1" || val === "yes";
      return (
        <div className="flex items-center gap-2">
          <Checkbox
            id={f.id}
            checked={checked}
            onCheckedChange={(c) => set(c ? "true" : "false")}
          />
          <Label htmlFor={f.id} className="text-sm font-normal">
            {f.field_name}{f.required && <span className="text-destructive"> *</span>}
          </Label>
        </div>
      );
    }
    if (type === "textarea" || (val && val.length > 80)) {
      return (
        <div className="space-y-1">
          <Label htmlFor={f.id} className="text-xs">
            {f.field_name}{f.required && <span className="text-destructive"> *</span>}
          </Label>
          <Textarea id={f.id} value={val} onChange={(e) => set(e.target.value)} rows={3} />
        </div>
      );
    }
    const inputType =
      type === "email" ? "email" :
      type === "number" ? "number" :
      type === "date" ? "date" : "text";
    return (
      <div className="space-y-1">
        <Label htmlFor={f.id} className="text-xs">
          {f.field_name}{f.required && <span className="text-destructive"> *</span>}
        </Label>
        <Input id={f.id} type={inputType} value={val} onChange={(e) => set(e.target.value)} />
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-5xl items-center justify-between p-4">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary px-3 py-1 text-sm font-bold text-primary-foreground">FillAI</div>
            <span className="text-sm text-muted-foreground">Signature de document</span>
          </div>
          <Badge
            variant={isSigned ? "default" : isExpired ? "destructive" : "secondary"}
            className={isSigned ? "bg-green-500/15 text-green-600 hover:bg-green-500/15" : ""}
          >
            {isSigned ? "Signé" : isExpired ? "Expiré" : "En attente de signature"}
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-4 p-4 lg:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            {doc.signed_url && doc.mime_type?.includes("pdf") ? (
              <div className="relative">
                <iframe
                  src={`${doc.signed_url}#view=FitH&toolbar=1`}
                  title="Document"
                  className="h-[60vh] w-full bg-muted md:h-[700px]"
                  sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                />
                <a
                  href={doc.signed_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute right-3 top-3 rounded-md bg-background/90 px-3 py-1 text-xs font-medium shadow hover:bg-background"
                >
                  Ouvrir dans un nouvel onglet ↗
                </a>
              </div>
            ) : (
              <div className="flex h-[400px] items-center justify-center text-sm text-muted-foreground">
                <div className="text-center">
                  <FileText className="mx-auto mb-2 h-10 w-10" />
                  Aperçu du document indisponible
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Document</p>
                <p className="font-medium">{doc.name}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">Signataire</p>
                <p className="text-sm">{request.signer_name}</p>
                <p className="text-xs text-muted-foreground">{request.signer_email}</p>
              </div>
              {request.message && (
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Message</p>
                  <p className="text-sm italic">"{request.message}"</p>
                </div>
              )}

              {!isSigned && !isExpired && hasFields && (
                <div className="flex items-center gap-2 text-xs">
                  <span className={`rounded-full px-2 py-0.5 ${step === "fill" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                    1. Remplir
                  </span>
                  <span className="text-muted-foreground">→</span>
                  <span className={`rounded-full px-2 py-0.5 ${step === "sign" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                    2. Signer
                  </span>
                </div>
              )}

              {isSigned ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-green-500/30 bg-green-500/10 p-4 text-center">
                    <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-green-500" />
                    <p className="text-sm font-medium">Merci d'avoir signé !</p>
                    {signatureUrl && (
                      <img src={signatureUrl} alt="Ta signature" className="mx-auto mt-3 max-h-20" />
                    )}
                  </div>
                  {signedPdfUrl && (
                    <Button asChild className="w-full">
                      <a href={signedPdfUrl} target="_blank" rel="noopener noreferrer" download>
                        <Download className="mr-2 h-4 w-4" />
                        Télécharger le document signé
                      </a>
                    </Button>
                  )}
                </div>
              ) : isExpired ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-center text-sm">
                  Cette demande de signature a expiré.
                </div>
              ) : step === "fill" ? (
                <>
                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {fields.map((f) => (
                      <div key={f.id}>{renderFieldInput(f)}</div>
                    ))}
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => setStep("sign")}
                    disabled={missingRequired.length > 0}
                  >
                    Continuer vers la signature
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                  {missingRequired.length > 0 && (
                    <p className="text-xs text-muted-foreground text-center">
                      {missingRequired.length} champ{missingRequired.length > 1 ? "s" : ""} obligatoire{missingRequired.length > 1 ? "s" : ""} restant{missingRequired.length > 1 ? "s" : ""}
                    </p>
                  )}
                </>
              ) : (
                <>
                  {hasFields && (
                    <Button variant="ghost" size="sm" onClick={() => setStep("fill")} className="w-fit -ml-2">
                      <ArrowLeft className="mr-1 h-4 w-4" />
                      Retour aux champs
                    </Button>
                  )}
                  <div className="rounded-lg border bg-muted/30 p-3">
                    {signatureUrl ? (
                      <img src={signatureUrl} alt="Aperçu de la signature" className="mx-auto max-h-24" />
                    ) : (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        Aucune signature pour le moment
                      </p>
                    )}
                    {hasSavedSignature && signatureUrl && (
                      <p className="mt-2 text-center text-xs text-muted-foreground">
                        Signature enregistrée utilisée
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setPadOpen(true)}>
                      <Pen className="mr-1 h-4 w-4" />
                      {signatureUrl ? "Modifier" : "Ajouter une signature"}
                    </Button>
                  </div>
                  <Button
                    className="w-full"
                    onClick={handleSubmit}
                    disabled={!signatureUrl || submitting}
                  >
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Envoyer la signature
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <SignaturePad
        open={padOpen}
        onOpenChange={setPadOpen}
        defaultName={request.signer_name}
        saveToProfile={!!authedUserId}
        onAdopt={(url) => { setSignatureUrl(url); setHasSavedSignature(false); }}
      />
    </div>
  );
}
