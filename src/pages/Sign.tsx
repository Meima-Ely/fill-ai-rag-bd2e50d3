import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileText,
  Pen,
  Download,
  ArrowLeft,
  ArrowRight,
  Lock,
  Check,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SignaturePad } from "@/components/SignaturePad";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const AR_RE = /[\u0600-\u06FF]/;

const TEXTS = {
  fr: {
    statusSigned: "Signé", statusExpired: "Expiré", statusPending: "En attente",
    stepFill: "Remplir", stepSign: "Signer",
    header: "Signature de document", secure: "Connexion sécurisée",
    docToSign: "Document à signer", open: "Ouvrir", noPreview: "Aperçu du document indisponible",
    signer: "Signataire", message: "Message",
    signedTitle: "Document signé", signedThanks: "Merci, votre signature a bien été enregistrée.",
    yourSigAlt: "Votre signature", download: "Télécharger le document signé",
    expiredTitle: "Demande expirée", expiredText: "Cette demande de signature n'est plus valable.",
    fillNote: "✍️ Votre signature sera ajoutée à l'étape suivante. Le cachet de l'entreprise est apposé automatiquement.",
    progress: "Progression",
    filled: (n: number, t: number) => `${n} / ${t} rempli${t > 1 ? "s" : ""}`,
    continue: "Continuer vers la signature",
    missing: (n: number) => `${n} champ${n > 1 ? "s" : ""} obligatoire${n > 1 ? "s" : ""} restant${n > 1 ? "s" : ""}`,
    back: "Retour aux champs", yourSignature: "Votre signature", noSig: "Aucune signature pour le moment",
    savedUsed: "Signature enregistrée utilisée", editSig: "Modifier la signature", addSig: "Ajouter une signature",
    send: "Envoyer la signature", legal: "En signant, vous confirmez avoir lu et accepté ce document.",
    sent: "Signature envoyée",
  },
  ar: {
    statusSigned: "موقّع", statusExpired: "منتهي", statusPending: "بانتظار التوقيع",
    stepFill: "البيانات", stepSign: "التوقيع",
    header: "توقيع مستند", secure: "اتصال آمن",
    docToSign: "مستند للتوقيع", open: "فتح", noPreview: "معاينة المستند غير متاحة",
    signer: "الموقّع", message: "الرسالة",
    signedTitle: "تم توقيع المستند", signedThanks: "شكرًا، تم تسجيل توقيعك بنجاح.",
    yourSigAlt: "توقيعك", download: "تحميل المستند الموقّع",
    expiredTitle: "انتهت صلاحية الطلب", expiredText: "طلب التوقيع هذا لم يعد صالحًا.",
    fillNote: "✍️ ستضيف توقيعك في الخطوة التالية، ويُضاف ختم المؤسسة تلقائيًا.",
    progress: "التقدّم",
    filled: (n: number, t: number) => `${n} من ${t}`,
    continue: "المتابعة إلى التوقيع",
    missing: (n: number) => `حقول إلزامية متبقية: ${n}`,
    back: "العودة إلى البيانات", yourSignature: "توقيعك", noSig: "لا يوجد توقيع بعد",
    savedUsed: "تم استخدام توقيعك المحفوظ", editSig: "تعديل التوقيع", addSig: "إضافة توقيع",
    send: "إرسال التوقيع", legal: "بالتوقيع، تؤكد أنك قرأت هذا المستند ووافقت عليه.",
    sent: "تم إرسال التوقيع",
  },
};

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
    id: string;
    signer_name: string;
    signer_email: string;
    status: string;
    message: string | null;
    expires_at: string;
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
        const fillable = fields.filter((f) => (f.field_type || "").toLowerCase() !== "signature");
        if (fillable.length > 0 && j.request.status !== "signed") setStep("fill");
        else setStep("sign");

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

  // Les champs « signature » ne se remplissent pas ici : la signature se dessine à l'étape 2
  // et le cachet de l'entreprise est apposé automatiquement.
  const fields = (data?.fields ?? []).filter(
    (f) => (f.field_type || "").toLowerCase() !== "signature",
  );
  const isAr = AR_RE.test(data?.document?.name ?? "") || fields.some((f) => AR_RE.test(f.field_name ?? ""));
  const T = isAr ? TEXTS.ar : TEXTS.fr;
  const filledCount = useMemo(
    () => fields.filter((f) => (fieldValues[f.id] ?? "").trim()).length,
    [fields, fieldValues],
  );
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
      toast.success(T.sent);
      setData((d) => (d ? { ...d, request: { ...d.request, status: "signed" } } : d));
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
  const fileExt = doc.name.split(".").pop()?.toUpperCase() ?? "FILE";

  const renderFieldInput = (f: SigField) => {
    const val = fieldValues[f.id] ?? "";
    const set = (v: string) => setFieldValues((p) => ({ ...p, [f.id]: v }));
    const type = (f.field_type || "text").toLowerCase();
    if (type === "checkbox") {
      const checked = val === "true" || val === "1" || val === "yes";
      return (
        <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-card/40 p-3 transition-colors hover:border-border">
          <Checkbox
            id={f.id}
            checked={checked}
            onCheckedChange={(c) => set(c ? "true" : "false")}
          />
          <Label htmlFor={f.id} className="cursor-pointer text-sm font-normal">
            {f.field_name}
            {f.required && <span className="ml-0.5 text-destructive">*</span>}
          </Label>
        </div>
      );
    }
    if (type === "textarea" || (val && val.length > 80)) {
      return (
        <div className="rounded-lg border border-border/60 bg-card/40 p-3 transition-colors focus-within:border-primary/60">
          <Label
            htmlFor={f.id}
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
          >
            {f.field_name}
            {f.required && <span className="ml-0.5 text-destructive">*</span>}
          </Label>
          <Textarea
            id={f.id}
            value={val}
            onChange={(e) => set(e.target.value)}
            rows={3}
            className="resize-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
          />
        </div>
      );
    }
    const inputType =
      type === "email"
        ? "email"
        : type === "number"
          ? "number"
          : type === "date"
            ? "date"
            : "text";
    return (
      <div className="rounded-lg border border-border/60 bg-card/40 p-3 transition-colors focus-within:border-primary/60">
        <Label
          htmlFor={f.id}
          className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
        >
          {f.field_name}
          {f.required && <span className="ml-0.5 text-destructive">*</span>}
        </Label>
        <Input
          id={f.id}
          type={inputType}
          value={val}
          onChange={(e) => set(e.target.value)}
          className="h-8 border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0"
        />
      </div>
    );
  };

  const StatusPill = () => {
    const cfg = isSigned
      ? { label: T.statusSigned, dot: "bg-green-500", wrap: "bg-green-500/10 text-green-600 border-green-500/20" }
      : isExpired
        ? { label: T.statusExpired, dot: "bg-destructive", wrap: "bg-destructive/10 text-destructive border-destructive/20" }
        : { label: T.statusPending, dot: "bg-amber-500", wrap: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
          cfg.wrap,
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
        {cfg.label}
      </span>
    );
  };

  const Stepper = () => {
    if (!hasFields || isSigned || isExpired) return null;
    const steps = [
      { key: "fill", label: T.stepFill },
      { key: "sign", label: T.stepSign },
    ] as const;
    return (
      <div className="flex items-center justify-center gap-2 px-2">
        {steps.map((s, i) => {
          const isActive = step === s.key;
          const isDone = step === "sign" && s.key === "fill";
          return (
            <div key={s.key} className="flex flex-1 items-center gap-2">
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                    isDone && "border-primary bg-primary text-primary-foreground",
                    isActive && "border-primary bg-primary text-primary-foreground shadow-sm",
                    !isActive && !isDone && "border-border bg-background text-muted-foreground",
                  )}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </div>
                <span
                  className={cn(
                    "text-[11px] font-medium",
                    isActive || isDone ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {s.label}
                </span>
              </div>
              {i < steps.length - 1 && (
                <div
                  className={cn(
                    "mb-5 h-px flex-1 transition-colors",
                    isDone ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} lang={isAr ? "ar" : "fr"} className="min-h-screen bg-gradient-to-b from-background to-muted/30">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">
              FillAI
            </div>
            <div className="h-4 w-px bg-border" />
            <span className="text-sm text-muted-foreground">{T.header}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              {T.secure}
            </span>
            <StatusPill />
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 p-4 py-6 lg:grid-cols-[1fr_400px] lg:py-8">
        {/* Document */}
        <Card className="overflow-hidden rounded-2xl border-border/60 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/30 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <FileText className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{doc.name}</p>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {fileExt} · {T.docToSign}
                </p>
              </div>
            </div>
            {doc.signed_url && (
              <a
                href={doc.signed_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {T.open}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <CardContent className="p-0">
            {doc.signed_url && doc.mime_type?.includes("pdf") ? (
              <iframe
                src={`${doc.signed_url}#view=FitH&toolbar=1`}
                title="Document"
                className="h-[60vh] w-full bg-muted md:h-[760px]"
                sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
              />
            ) : (
              <div className="flex h-[400px] items-center justify-center">
                <div className="text-center">
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-muted/40">
                    <FileText className="h-7 w-7 text-muted-foreground" />
                  </div>
                  <p className="text-sm text-muted-foreground">{T.noPreview}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right panel */}
        <div className="space-y-4">
          <Stepper />

          <Card className="rounded-2xl border-border/60 shadow-sm">
            <CardContent className="space-y-5 p-6">
              {/* Info block */}
              <div className="space-y-3">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {T.signer}
                  </p>
                  <p className="text-sm font-medium">{request.signer_name}</p>
                  <p className="text-xs text-muted-foreground">{request.signer_email}</p>
                </div>
                {request.message && (
                  <>
                    <div className="h-px bg-border/60" />
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        {T.message}
                      </p>
                      <p className="text-sm italic text-foreground/80">"{request.message}"</p>
                    </div>
                  </>
                )}
              </div>

              <div className="h-px bg-border/60" />

              {isSigned ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-5 text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-500/15">
                      <CheckCircle2 className="h-7 w-7 text-green-600" />
                    </div>
                    <p className="text-base font-semibold">{T.signedTitle}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {T.signedThanks}
                    </p>
                    {signatureUrl && (
                      <div className="mt-4 rounded-lg border border-border/60 bg-background p-3">
                        <img
                          src={signatureUrl}
                          alt={T.yourSigAlt}
                          className="mx-auto max-h-20"
                        />
                      </div>
                    )}
                  </div>
                  {signedPdfUrl && (
                    <Button asChild size="lg" className="h-12 w-full text-base font-semibold shadow-md transition-shadow hover:shadow-lg">
                      <a href={signedPdfUrl} target="_blank" rel="noopener noreferrer" download>
                        <Download className="me-2 h-4 w-4" />
                        {T.download}
                      </a>
                    </Button>
                  )}
                </div>
              ) : isExpired ? (
                <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-5 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15">
                    <AlertCircle className="h-7 w-7 text-destructive" />
                  </div>
                  <p className="text-base font-semibold">{T.expiredTitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {T.expiredText}
                  </p>
                </div>
              ) : step === "fill" ? (
                <>
                  <div className="space-y-2.5 max-h-[440px] overflow-y-auto pe-1">
                    {fields.map((f) => (
                      <div key={f.id}>{renderFieldInput(f)}</div>
                    ))}
                    <p className="px-1 text-xs text-muted-foreground">
                      {T.fillNote}
                    </p>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
                    <span className="text-muted-foreground">{T.progress}</span>
                    <span className="font-medium">
                      {T.filled(filledCount, fields.length)}
                    </span>
                  </div>
                  <Button
                    size="lg"
                    className="h-12 w-full text-base font-semibold shadow-md transition-shadow hover:shadow-lg"
                    onClick={() => setStep("sign")}
                    disabled={missingRequired.length > 0}
                  >
                    {T.continue}
                    <ArrowRight className="ms-2 h-4 w-4 rtl:rotate-180" />
                  </Button>
                  {missingRequired.length > 0 && (
                    <p className="text-center text-xs text-muted-foreground">
                      {T.missing(missingRequired.length)}
                    </p>
                  )}
                </>
              ) : (
                <>
                  {hasFields && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStep("fill")}
                      className="-ms-2 w-fit text-muted-foreground hover:text-foreground"
                    >
                      <ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />
                      {T.back}
                    </Button>
                  )}
                  <div>
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      {T.yourSignature}
                    </p>
                    <div className="flex min-h-[120px] items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 p-4">
                      {signatureUrl ? (
                        <img src={signatureUrl} alt="Aperçu de la signature" className="max-h-24" />
                      ) : (
                        <p className="text-center text-xs text-muted-foreground">
                          {T.noSig}
                        </p>
                      )}
                    </div>
                    {hasSavedSignature && signatureUrl && (
                      <p className="mt-2 text-center text-[11px] text-muted-foreground">
                        {T.savedUsed}
                      </p>
                    )}
                  </div>
                  <Button variant="outline" className="w-full" onClick={() => setPadOpen(true)}>
                    <Pen className="me-2 h-4 w-4" />
                    {signatureUrl ? T.editSig : T.addSig}
                  </Button>
                  <Button
                    size="lg"
                    className="h-12 w-full text-base font-semibold shadow-md transition-shadow hover:shadow-lg"
                    onClick={handleSubmit}
                    disabled={!signatureUrl || submitting}
                  >
                    {submitting ? (
                      <Loader2 className="me-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="me-2 h-4 w-4" />
                    )}
                    {T.send}
                  </Button>
                  <p className="text-center text-[11px] text-muted-foreground">
                    {T.legal}
                  </p>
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
        lang={isAr ? "ar" : "fr"}
        saveToProfile={!!authedUserId}
        onAdopt={(url) => {
          setSignatureUrl(url);
          setHasSavedSignature(false);
        }}
      />
    </div>
  );
}
