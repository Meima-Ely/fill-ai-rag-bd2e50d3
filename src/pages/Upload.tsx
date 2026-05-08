import { useCallback, useEffect, useState } from "react";
import { useDropzone } from "react-dropzone";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  FileText,
  ScanSearch,
  PenLine,
  Send,
  Download,
  CloudUpload,
  Loader2,
  Sparkles,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { EmailComposer } from "@/components/EmailComposer";
import { PDFEditor, type EditorField, type FieldType as EditorFieldType } from "@/components/PDFEditor";
import { SignaturePad } from "@/components/SignaturePad";
import { SignaturePlacer } from "@/components/SignaturePlacer";
import { Pencil, ShieldCheck } from "lucide-react";

const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPTED = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

type Step = 1 | 2 | 3 | 4;

interface DocumentRow {
  id: string;
  name: string;
  file_path: string;
  mime_type: string;
  size_bytes: number;
  pages: number | null;
  status: string;
  fields_total: number;
  fields_filled: number;
}

interface FieldRow {
  id: string;
  field_name: string;
  acro_field_name: string | null;
  field_type: string;
  page_number: number;
  confidence: number | null;
  value: string | null;
  source: string | null;
  required: boolean;
}

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function confidenceTone(c: number | null) {
  if (c == null) return "bg-muted text-muted-foreground";
  if (c >= 0.85) return "bg-success/15 text-success border border-success/30";
  if (c >= 0.6) return "bg-warning/15 text-warning border border-warning/30";
  return "bg-destructive/15 text-destructive border border-destructive/30";
}

export default function Upload() {
  const { user } = useAuth();
  const [step, setStep] = useState<Step>(1);
  const [doc, setDoc] = useState<DocumentRow | null>(null);
  const [fields, setFields] = useState<FieldRow[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [filling, setFilling] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [signOpen, setSignOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<string | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [signedPath, setSignedPath] = useState<string | null>(null);
  const [filledPath, setFilledPath] = useState<string | null>(null);

  const onDrop = useCallback(
    async (accepted: File[], rejected: any[]) => {
      if (!user) {
        toast.error("Connecte-toi d'abord.");
        return;
      }
      if (rejected.length > 0) {
        const r = rejected[0];
        if (r.errors?.[0]?.code === "file-too-large") {
          toast.error("Fichier trop volumineux. 20 Mo max.");
        } else {
          toast.error("Fichier invalide. Seuls PDF ou DOCX sont acceptés.");
        }
        return;
      }
      const file = accepted[0];
      if (!file) return;

      setUploading(true);
      setProgress(5);

      try {
        const path = `${user.id}/${Date.now()}-${file.name}`;
        // Simulated progress while uploading (Storage SDK doesn't expose progress events for browser)
        const pTimer = setInterval(() => {
          setProgress((p) => (p < 80 ? p + 5 : p));
        }, 150);

        const { error: upErr } = await supabase.storage
          .from("documents")
          .upload(path, file, { contentType: file.type, upsert: false });
        clearInterval(pTimer);

        if (upErr) throw upErr;
        setProgress(90);

        const { data: row, error: insErr } = await supabase
          .from("documents")
          .insert({
            user_id: user.id,
            name: file.name,
            file_path: path,
            mime_type: file.type,
            size_bytes: file.size,
            status: "uploaded",
          })
          .select()
          .single();
        if (insErr || !row) throw insErr ?? new Error("Insert failed");

        setProgress(100);
        setDoc(row as DocumentRow);

        // Preview URL (signed)
        if (file.type === "application/pdf") {
          const { data: signed } = await supabase.storage
            .from("documents")
            .createSignedUrl(path, 3600);
          setPreviewUrl(signed?.signedUrl ?? null);
        }

        toast.success("Téléversé — analyse des champs en cours…");
        setStep(2);
        runAnalysis(row.id);
      } catch (e: any) {
        toast.error(e.message ?? "Échec du téléversement");
      } finally {
        setUploading(false);
      }
    },
    [user]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED,
    maxSize: MAX_BYTES,
    multiple: false,
    disabled: uploading || step !== 1,
  });

  async function runAnalysis(documentId: string) {
    setAnalyzing(true);
    setAnalyzeStage("Téléversement…");
    await new Promise((r) => setTimeout(r, 300));
    setAnalyzeStage("Analyse du document…");
    try {
      const { data, error } = await supabase.functions.invoke("analyze-document", {
        body: { document_id: documentId },
      });
      if (error) throw error;
      setAnalyzeStage("Détection des champs…");

      const { data: freshDoc } = await supabase
        .from("documents")
        .select("*")
        .eq("id", documentId)
        .single();
      if (freshDoc) setDoc(freshDoc as DocumentRow);

      const { data: fld } = await supabase
        .from("document_fields")
        .select("*")
        .eq("document_id", documentId)
        .order("page_number");
      const list = (fld ?? []) as FieldRow[];
      setFields(list);

      // Mark high-confidence ones as auto-filled placeholders (MVP — real RAG later)
      const updates = list
        .filter((f) => f.confidence != null && f.confidence >= 0.85 && !f.value)
        .map((f) => ({ id: f.id, value: "—", source: "rag" }));
      if (updates.length > 0) {
        for (const u of updates) {
          await supabase
            .from("document_fields")
            .update({ value: u.value, source: u.source })
            .eq("id", u.id);
        }
      }
      toast.success(`${list.length} champ(s) détecté(s).`);
    } catch (e: any) {
      const msg = e?.message ?? "Échec de l'analyse";
      if (msg.includes("Rate")) toast.error("Limite de débit dépassée — réessaie dans un instant.");
      else if (msg.includes("credits")) toast.error("Crédits IA épuisés. Ajoute des fonds dans Paramètres.");
      else toast.error(msg);
    } finally {
      setAnalyzing(false);
      setAnalyzeStage("");
    }
  }

  function reset() {
    setStep(1);
    setDoc(null);
    setFields([]);
    setPreviewUrl(null);
    setProgress(0);
  }

  async function generateFilledPreview() {
    if (!doc) return;

    setFilling(true);
    try {
      // Ensure all manually entered values are persisted server-side before filling
      const dirty = fields.filter((f) => f.value != null && f.value !== "");
      if (dirty.length > 0) {
        await Promise.all(
          dirty.map((f) =>
            supabase.from("document_fields").update({ value: f.value }).eq("id", f.id),
          ),
        );
      }

      // Send values keyed by document_fields.id (authoritative), acro_field_name, AND field_name
      // so the edge function can resolve them via any of those without ambiguity.
      const fieldValues: Record<string, string> = {};
      for (const f of dirty) {
        const v = f.value as string;
        fieldValues[f.id] = v;
        if (f.acro_field_name) fieldValues[f.acro_field_name] = v;
        if (f.field_name) fieldValues[f.field_name] = v;
      }

      console.log("[Upload] generateFilledPreview", {
        document_id: doc.id,
        field_count: dirty.length,
        field_values: fieldValues,
      });

      // Allow continuing with no values: the edge function may detect the doc
      // is already pre-filled (already_filled: true) and short-circuit.

      const { data, error } = await supabase.functions.invoke("fill-document", {
        body: {
          document_id: doc.id,
          field_values: fieldValues,
        },
      });

      if (error) {
        console.error("[Upload] fill-document supabase error (raw):", error);
        // Try to surface details if the function returned a body
        // @ts-ignore - context may include response
        const ctx = (error as any).context;
        if (ctx?.body) console.error("[Upload] fill-document error body:", ctx.body);
        throw error;
      }

      console.log("[Upload] fill-document response", data);

      if (data?.already_filled) {
        toast.success("Ce document est déjà rempli ✓");
      } else if (data?.partial) {
        console.warn("[Upload] fill-document returned partial result:", data?.error);
        toast.error(data?.error ?? "Échec du remplissage");
      }

      if (!data?.filled_url) {
        console.error("[Upload] fill-document returned no filled_url:", data);
        return;
      }

      // Bust any cache so the preview reflects the new file
      const bust = data.filled_url.includes("?") ? "&" : "?";
      setPreviewUrl(`${data.filled_url}${bust}t=${Date.now()}`);
      const newFilledPath = data.filled_path ?? data.file_path ?? null;
      if (newFilledPath) {
        console.log("[Upload] setFilledPath", newFilledPath);
        setFilledPath(newFilledPath);
      }
      setDoc((current) =>
        current
          ? {
              ...current,
              status: data.partial ? current.status : "filled",
              fields_filled: data.fields_filled ?? current.fields_filled,
            }
          : current,
      );
      setStep(4);
    } catch (e: any) {
      console.error("[Upload] generateFilledPreview fatal error:", e);
      toast.error(e.message ?? "Échec de la génération du PDF rempli");
    } finally {
      setFilling(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Téléverser & Remplir"
        description="Téléverse n'importe quel document — FillAI détecte les champs et les remplit automatiquement."
        actions={doc && <Button variant="outline" onClick={reset}>Nouveau document</Button>}
      />

      <Stepper current={step} />

      <div className="mt-6">
        {step === 1 && (
          <UploadStep
            getRootProps={getRootProps}
            getInputProps={getInputProps}
            isDragActive={isDragActive}
            uploading={uploading}
            progress={progress}
          />
        )}

        {step === 2 && doc && (
          <AnalyzeStep
            doc={doc}
            analyzing={analyzing}
            stage={analyzeStage}
            fields={fields}
            onContinue={() => setStep(3)}
          />
        )}

        {step === 3 && doc && (
          <FillStep
            doc={doc}
            fields={fields}
            setFields={setFields}
            previewUrl={previewUrl}
            filling={filling}
            onContinue={generateFilledPreview}
          />
        )}

        {step === 4 && doc && (
          <ExportStep
            doc={doc}
            previewUrl={signedUrl ?? previewUrl}
            signed={!!signedUrl}
            filePath={signedPath ?? filledPath ?? doc.file_path}
            pendingSignature={pendingSignature}
            onSign={() => setSignOpen(true)}
            onEmail={() => setEmailOpen(true)}
            onSignatureConfirmed={(url, path) => {
              setSignedUrl(url);
              setSignedPath(path);
              setPendingSignature(null);
              toast.success("Document signé");
            }}
            onCancelPlacement={() => setPendingSignature(null)}
          />
        )}
      </div>

      <SignaturePad
        open={signOpen}
        onOpenChange={setSignOpen}
        saveToProfile
        onAdopt={(dataUrl) => {
          setPendingSignature(dataUrl);
          setSignedUrl(null);
          setSignedPath(null);
          toast.success("Signature ajoutée — place-la sur le document");
        }}
      />
      <EmailComposer
        open={emailOpen}
        onOpenChange={(o) => {
          if (o) {
            const attachPath = signedPath ?? doc?.file_path;
            console.log("[Upload] Opening EmailComposer with attachment:", {
              usingSigned: !!signedPath,
              signedUrl,
              signedPath,
              fallbackPath: doc?.file_path,
              finalPath: attachPath,
            });
          }
          setEmailOpen(o);
        }}
        documentId={doc?.id}
        documentName={doc?.name}
        documentPath={signedPath ?? doc?.file_path}
        documentType={doc?.mime_type}
        fields={fields}
      />
    </div>
  );
}

/* ---------- Stepper ---------- */

function Stepper({ current }: { current: Step }) {
  const steps = [
    { n: 1, label: "Téléverser", icon: UploadCloud },
    { n: 2, label: "Analyser", icon: ScanSearch },
    { n: 3, label: "Remplir", icon: Sparkles },
    { n: 4, label: "Exporter", icon: Send },
  ];
  return (
    <div className="flex items-center gap-2">
      {steps.map((s, i) => {
        const active = current === s.n;
        const done = current > s.n;
        return (
          <div key={s.n} className="flex flex-1 items-center gap-2">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-glow"
                  : done
                  ? "bg-success text-success-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {done ? <CheckCircle2 className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
            </div>
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Étape {s.n}
              </span>
              <span className={`text-sm ${active ? "font-semibold" : ""}`}>{s.label}</span>
            </div>
            {i < steps.length - 1 && <div className="h-px flex-1 bg-border" />}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Step 1: Upload ---------- */

function UploadStep(props: {
  getRootProps: any;
  getInputProps: any;
  isDragActive: boolean;
  uploading: boolean;
  progress: number;
}) {
  return (
    <Card>
      <CardContent className="p-6">
        <div
          {...props.getRootProps()}
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-16 text-center transition-colors ${
            props.isDragActive
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/30 hover:border-primary/50"
          }`}
        >
          <input {...props.getInputProps()} />
          <UploadCloud className="h-12 w-12 text-primary transition-transform group-hover:-translate-y-1" />
          <p className="mt-4 text-base font-medium">
            {props.isDragActive ? "Dépose le fichier ici" : "Glisse-dépose ton document ici"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            ou clique pour parcourir — PDF ou DOCX, 20 Mo max
          </p>
        </div>

        <AnimatePresence>
          {props.uploading && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-6"
            >
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Téléversement…
                </span>
                <span className="font-medium">{props.progress}%</span>
              </div>
              <Progress value={props.progress} />
            </motion.div>
          )}
        </AnimatePresence>
      </CardContent>
    </Card>
  );
}

/* ---------- Step 2: Analyze ---------- */

function AnalyzeStep({
  doc,
  analyzing,
  stage,
  fields,
  onContinue,
}: {
  doc: DocumentRow;
  analyzing: boolean;
  stage: string;
  fields: FieldRow[];
  onContinue: () => void;
}) {
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex items-center gap-4 p-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <div className="font-medium">{doc.name}</div>
            <div className="text-xs text-muted-foreground">
              {fmtSize(doc.size_bytes)} · {doc.pages ?? "—"} page(s)
            </div>
          </div>
          <Badge variant="outline">{doc.mime_type.includes("pdf") ? "PDF" : "DOCX"}</Badge>
        </CardContent>
      </Card>

      {analyzing ? (
        <Card>
          <CardContent className="space-y-3 p-6">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              {stage || "Traitement en cours…"}
            </div>
            <div className="space-y-2">
              <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Champ</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead className="text-right">Confiance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fields.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                      Aucun champ détecté.
                    </TableCell>
                  </TableRow>
                )}
                {fields.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">{f.field_name}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {f.field_type}
                      </Badge>
                    </TableCell>
                    <TableCell>{f.page_number}</TableCell>
                    <TableCell className="text-right">
                      <span className={`inline-flex rounded-md px-2 py-0.5 text-xs ${confidenceTone(f.confidence)}`}>
                        {f.confidence != null ? `${Math.round(f.confidence * 100)}%` : "—"}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex justify-end p-4">
              <Button onClick={onContinue} disabled={fields.length === 0}>
                Passer au remplissage →
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ---------- Step 3: Fill ---------- */

function FillStep({
  doc,
  fields,
  setFields,
  previewUrl,
  filling,
  onContinue,
}: {
  doc: DocumentRow;
  fields: FieldRow[];
  setFields: (f: FieldRow[]) => void;
  previewUrl: string | null;
  filling: boolean;
  onContinue: () => Promise<void>;
}) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const editorFields: EditorField[] = fields.map((f) => {
    const allowed: EditorFieldType[] = ["text", "checkbox", "date", "number", "signature"];
    const type = (allowed.includes(f.field_type as EditorFieldType)
      ? f.field_type
      : "text") as EditorFieldType;
    return {
      id: f.id,
      page: f.page_number,
      type,
      origin: "auto",
      x: 0.1, y: 0.1 + (fields.indexOf(f) % 10) * 0.05,
      width: 0.3, height: 0.03,
      value: f.value ?? undefined,
      label: f.field_name,
      required: f.required,
      confidence: f.confidence ?? undefined,
    };
  });

  async function updateField(id: string, value: string) {
    setFields(fields.map((f) => (f.id === id ? { ...f, value, source: f.source ?? "user" } : f)));
    await supabase.from("document_fields").update({ value }).eq("id", id);
  }

  async function suggest(field: FieldRow) {
    setSavingId(field.id);
    try {
      const { data, error } = await supabase.functions.invoke("suggest-field-value", {
        body: {
          field_name: field.field_name,
          field_type: field.field_type,
          document_name: doc.name,
        },
      });
      if (error) throw error;
      const s = data?.suggestion;
      if (s) {
        await updateField(field.id, s);
        toast.success("Valeur suggérée appliquée.");
      }
    } catch (e: any) {
      toast.error(e.message ?? "Échec de la suggestion");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <>
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">Champs ({fields.length})</div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditorOpen(true)}>
                <Pencil className="mr-1 h-3.5 w-3.5" />
                Édition manuelle
              </Button>
              <Button size="sm" onClick={() => void onContinue()} disabled={filling}>
                {filling ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                {filling ? "Génération du PDF…" : "Continuer →"}
              </Button>
            </div>
          </div>
          <div className="space-y-3">
            {fields.map((f) => {
              const filled = !!f.value && f.value !== "—";
              const isAuto = f.source === "rag" && filled;
              return (
                <div key={f.id} className="rounded-lg border border-border p-3">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">{f.field_name}</div>
                      <div className="text-xs text-muted-foreground">
                        Page {f.page_number} · {f.field_type}
                      </div>
                    </div>
                    {isAuto ? (
                      <Badge className="bg-success/15 text-success border-success/30 hover:bg-success/15">
                        Pré-rempli
                      </Badge>
                    ) : (
                      <Badge className="bg-warning/15 text-warning border-warning/30 hover:bg-warning/15">
                        À compléter
                      </Badge>
                    )}
                  </div>
                  <FieldInput
                    field={f}
                    onChange={(v) => updateField(f.id, v)}
                  />
                  <div className="mt-2 flex items-center justify-between">
                    {f.source === "rag" && (
                      <span className="text-[11px] text-muted-foreground">Source : RAG entreprise</span>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-primary"
                      onClick={() => suggest(f)}
                      disabled={savingId === f.id}
                    >
                      {savingId === f.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="mr-1 h-3 w-3" />
                      )}
                      Suggestion IA
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <PdfPreview url={previewUrl} mime={doc.mime_type} />
        </CardContent>
      </Card>
    </div>

    <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
      <DialogContent className="max-w-[95vw] sm:max-w-[95vw] p-4">
        <DialogHeader>
          <DialogTitle>Éditeur manuel des champs — {doc.name}</DialogTitle>
        </DialogHeader>
        {previewUrl ? (
          <PDFEditor
            fileUrl={previewUrl}
            initialFields={editorFields}
            onApply={() => { setEditorOpen(false); toast.success("Modifications enregistrées"); }}
          />
        ) : (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Aperçu PDF non disponible.
          </div>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}

function SignatureFieldInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="space-y-2">
        <div className="rounded-lg border bg-muted/30 p-3">
          {value?.startsWith("data:image/") ? (
            <img src={value} alt="Aperçu de la signature" className="mx-auto max-h-20" />
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Aucune signature ajoutée
            </p>
          )}
        </div>
        <Button type="button" variant="outline" className="w-full" onClick={() => setOpen(true)}>
          <PenLine className="mr-2 h-4 w-4" />
          {value ? "Modifier la signature" : "Ajouter une signature"}
        </Button>
      </div>

      <SignaturePad
        open={open}
        onOpenChange={setOpen}
        saveToProfile
        onAdopt={onChange}
      />
    </>
  );
}

function FieldInput({
  field,
  onChange,
}: {
  field: FieldRow;
  onChange: (v: string) => void;
}) {
  const value = field.value ?? "";
  switch (field.field_type) {
    case "signature":
      return <SignatureFieldInput value={value} onChange={onChange} />;
    case "date":
      return <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
    case "number":
    case "currency":
      return <Input type="number" value={value} onChange={(e) => onChange(e.target.value)} />;
    case "select":
      return (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger>
            <SelectValue placeholder="Sélectionner…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="option-1">Option 1</SelectItem>
            <SelectItem value="option-2">Option 2</SelectItem>
          </SelectContent>
        </Select>
      );
    case "email":
      return <Input type="email" value={value} onChange={(e) => onChange(e.target.value)} />;
    case "phone":
      return <Input type="tel" value={value} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input value={value} onChange={(e) => onChange(e.target.value)} />;
  }
}

function PdfPreview({ url, mime }: { url: string | null; mime: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const isPdf = !!url && mime.includes("pdf");

  useEffect(() => {
    if (!isPdf || !url) {
      setBlobUrl(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setFetchError(null);
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      } catch (e) {
        if (!cancelled) setFetchError(e instanceof Error ? e.message : "Échec du chargement du PDF");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [url, isPdf]);

  if (!url) {
    return (
      <div className="flex h-full min-h-[400px] items-center justify-center bg-muted/30 p-8 text-center text-sm text-muted-foreground">
        <div>
          <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin" />
          Génération de l'aperçu…
        </div>
      </div>
    );
  }

  if (!isPdf) {
    return (
      <div className="flex h-full min-h-[400px] items-center justify-center bg-muted/30 p-8 text-center text-sm text-muted-foreground">
        <div>
          <FileText className="mx-auto mb-2 h-10 w-10" />
          Aperçu indisponible pour ce type de fichier.
        </div>
      </div>
    );
  }

  const openUrl = blobUrl ?? url;
  const iframeSrc = blobUrl ? `${blobUrl}#view=FitH&toolbar=1` : null;

  return (
    <div className="relative">
      {loading && !iframeSrc && (
        <div className="flex h-[60vh] w-full items-center justify-center bg-muted md:h-[700px]">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {iframeSrc && (
        <iframe
          src={iframeSrc}
          title="Aperçu PDF"
          className="h-[60vh] w-full bg-muted md:h-[700px]"
        />
      )}
      {fetchError && !iframeSrc && (
        <div className="flex h-[60vh] w-full flex-col items-center justify-center gap-2 bg-muted p-6 text-center text-sm text-muted-foreground md:h-[700px]">
          <AlertCircle className="h-6 w-6 text-destructive" />
          <p>Impossible d'afficher le PDF ici ({fetchError}).</p>
          <p>Utilise « Ouvrir dans un nouvel onglet » pour visualiser le document.</p>
        </div>
      )}
      <Button
        asChild
        variant="secondary"
        size="sm"
        className="absolute right-3 top-3 z-10 shadow-sm"
      >
        <a href={openUrl} target="_blank" rel="noopener noreferrer">
          Ouvrir dans un nouvel onglet ↗
        </a>
      </Button>
    </div>
  );
}

/* ---------- Step 4: Export ---------- */

function ExportStep({
  doc,
  previewUrl,
  signed,
  filePath,
  pendingSignature,
  onSign,
  onEmail,
  onSignatureConfirmed,
  onCancelPlacement,
}: {
  doc: DocumentRow;
  previewUrl: string | null;
  signed: boolean;
  filePath: string;
  pendingSignature: string | null;
  onSign: () => void;
  onEmail: () => void;
  onSignatureConfirmed: (url: string, path: string) => void;
  onCancelPlacement: () => void;
}) {
  const [placerKey, setPlacerKey] = useState(0);
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.functions.invoke("connector-status", { body: {} });
        setDriveConnected(!!(data as any)?.env?.google_drive);
      } catch {
        setDriveConnected(false);
      }
    })();
  }, []);

  async function downloadFinal() {
    const url = previewUrl;
    if (!url) {
      toast.error("Aucun document disponible");
      return;
    }
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = obj;
      a.download = signed ? `signed-${doc.name}` : doc.name;
      a.click();
      URL.revokeObjectURL(obj);
    } catch {
      toast.error("Échec du téléchargement");
    }
  }

  async function saveToDrive() {
    if (!driveConnected) {
      toast.info("Connecte d'abord Google Drive dans Paramètres → Connecteurs.");
      return;
    }
    const pathToSend = filePath || doc.file_path;
    console.log("[Upload] saveToDrive sending", {
      filePath,
      fallback_doc_file_path: doc.file_path,
      pathToSend,
      name: doc.name,
      signed,
    });
    if (!pathToSend) {
      toast.error("Aucun fichier disponible à téléverser pour le moment.");
      return;
    }
    setUploadingDrive(true);
    try {
      const name = signed ? `signed-${doc.name}` : doc.name;
      const { data, error } = await supabase.functions.invoke("drive-upload", {
        body: { document_path: pathToSend, name },
      });

      // Try to surface the real error body when supabase wraps a non-2xx
      if (error) {
        let detail = error.message;
        try {
          const ctx: any = (error as any).context;
          if (ctx && typeof ctx.text === "function") {
            const body = await ctx.text();
            console.error("[Upload] drive-upload error body:", body);
            try {
              const parsed = JSON.parse(body);
              detail = parsed.error || parsed.message || body || detail;
            } catch {
              detail = body || detail;
            }
          }
        } catch (parseErr) {
          console.error("[Upload] failed to read drive-upload error context", parseErr);
        }
        throw new Error(detail);
      }

      if ((data as any)?.error) {
        throw new Error(
          typeof (data as any).error === "string" ? (data as any).error : "Échec du téléversement",
        );
      }

      const link = (data as any)?.file?.webViewLink;
      toast.success("Enregistré dans Google Drive", {
        action: link ? { label: "Ouvrir", onClick: () => window.open(link, "_blank") } : undefined,
      });
    } catch (e: any) {
      console.error("[Upload] saveToDrive failed", e);
      toast.error(e?.message ?? "Échec de l'enregistrement sur Drive");
    } finally {
      setUploadingDrive(false);
    }
  }

  const showPlacer = !!pendingSignature && !!previewUrl && doc.mime_type.includes("pdf");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardContent className="p-6 space-y-3">
          <h3 className="text-base font-semibold">Prêt à exporter</h3>
          <p className="text-sm text-muted-foreground">
            Ton document <span className="font-medium">{doc.name}</span> est prêt. Choisis comment le transmettre.
          </p>
          <div className="grid gap-2 pt-2">
            <Button onClick={downloadFinal} className="justify-start" disabled={!previewUrl}>
              <Download className="mr-2 h-4 w-4" />
              Télécharger le PDF {signed ? "signé" : "rempli"}
            </Button>
            <Button variant="outline" onClick={onSign} className="justify-start">
              <PenLine className="mr-2 h-4 w-4" />
              {signed ? "Signer à nouveau" : "Ajouter une signature"}
            </Button>
            <Button variant="outline" onClick={onEmail} className="justify-start" disabled={!previewUrl}>
              <Send className="mr-2 h-4 w-4" />
              Envoyer par e-mail
            </Button>
            <Button
              variant="outline"
              className="justify-start"
              onClick={saveToDrive}
              disabled={uploadingDrive || driveConnected === null}
            >
              {uploadingDrive ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CloudUpload className="mr-2 h-4 w-4" />
              )}
              {uploadingDrive ? "Téléversement…" : "Enregistrer sur Drive"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {showPlacer ? (
            <div className="p-3">
              <SignaturePlacer
                key={placerKey}
                pdfUrl={previewUrl!}
                signatureDataUrl={pendingSignature!}
                documentId={doc.id}
                onConfirmed={onSignatureConfirmed}
                onCancel={onCancelPlacement}
                onReposition={() => setPlacerKey((k) => k + 1)}
              />
            </div>
          ) : (
            <div className="relative">
              <PdfPreview url={previewUrl} mime={doc.mime_type} />
              {signed && (
                <Badge className="absolute left-3 top-3 z-10 bg-success text-success-foreground border-success/30 hover:bg-success">
                  <ShieldCheck className="mr-1 h-3 w-3" />
                  Signé ✓
                </Badge>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------- Modals ---------- */

function EmailDialog({
  open,
  onOpenChange,
  to,
  setTo,
  body,
  setBody,
  documentName,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  to: string;
  setTo: (v: string) => void;
  body: string;
  setBody: (v: string) => void;
  documentName?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Envoyer par e-mail</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="to">Destinataire</Label>
            <Input id="to" type="email" placeholder="nom@exemple.com" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="body">Message</Label>
            <Textarea
              id="body"
              rows={6}
              placeholder={`Bonjour,\n\nVous trouverez ci-joint « ${documentName ?? "document"} » pour relecture et signature.\n\nMerci.`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button
            onClick={() => {
              toast.success("E-mail mis en file (démo). Connecte Resend ou Gmail dans Paramètres.");
              onOpenChange(false);
            }}
          >
            <Send className="mr-2 h-4 w-4" />
            Envoyer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
