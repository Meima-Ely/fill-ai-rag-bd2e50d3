import { useState } from "react";
import { Wand2, Loader2, Send, FileText, Sparkles, Download } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";

const TEMPLATE_TYPES = [
  { id: "contract", label: "Contract" },
  { id: "nda", label: "NDA" },
  { id: "invoice", label: "Invoice" },
  { id: "letter", label: "Letter" },
  { id: "custom", label: "Custom" },
] as const;

interface GeneratedField {
  name: string;
  label: string;
  type: string;
}

interface GeneratedDoc {
  document_id: string;
  file_path: string;
  signed_url: string | null;
  title: string;
  fields: GeneratedField[];
}

export default function Create() {
  const [templateType, setTemplateType] = useState<string>("contract");
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [doc, setDoc] = useState<GeneratedDoc | null>(null);

  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  async function generate() {
    if (prompt.trim().length < 10) {
      toast.error("Describe your document in a bit more detail.");
      return;
    }
    setGenerating(true);
    setDoc(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-template", {
        body: { template_type: templateType, prompt },
      });
      if (error) {
        const ctxBody = await (error as any).context?.text?.();
        const detail = ctxBody ? (JSON.parse(ctxBody).error ?? error.message) : error.message;
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      setDoc(data as GeneratedDoc);
      toast.success("Template generated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to generate template");
    } finally {
      setGenerating(false);
    }
  }

  async function send() {
    if (!doc) return;
    if (!signerEmail || !signerName) {
      toast.error("Recipient name and email are required.");
      return;
    }
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-signature-request", {
        body: {
          document_id: doc.document_id,
          signer_name: signerName,
          signer_email: signerEmail,
          message: message || null,
          app_url: window.location.origin,
        },
      });
      if (error) {
        const ctxBody = await (error as any).context?.text?.();
        const detail = ctxBody ? (JSON.parse(ctxBody).error ?? error.message) : error.message;
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
      toast.success(`Sent to ${signerEmail}`);
      setSignerName("");
      setSignerEmail("");
      setMessage("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create"
        description="Describe what you need. AI generates a fillable PDF you can email for signature."
        icon={Wand2}
      />

      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="space-y-2">
            <Label>Template type</Label>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_TYPES.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  variant={templateType === t.id ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTemplateType(t.id)}
                >
                  {t.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="prompt">Describe your document</Label>
            <Textarea
              id="prompt"
              rows={5}
              placeholder="e.g. Mutual NDA between Acme Inc. and an independent contractor for a 12-month engagement covering product roadmap and customer data."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <Button onClick={generate} disabled={generating} className="gap-2">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? "Generating…" : "Generate fillable PDF"}
          </Button>
        </CardContent>
      </Card>

      {doc && (
        <Card>
          <CardContent className="space-y-6 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <FileText className="mt-1 h-5 w-5 text-primary" />
                <div>
                  <h3 className="font-semibold">{doc.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {doc.fields.length} fillable field{doc.fields.length === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              {doc.signed_url && (
                <Button variant="outline" size="sm" asChild className="gap-2">
                  <a href={doc.signed_url} target="_blank" rel="noopener noreferrer">
                    <Download className="h-4 w-4" />
                    Preview PDF
                  </a>
                </Button>
              )}
            </div>

            {doc.signed_url && (
              <iframe
                title="PDF preview"
                src={doc.signed_url}
                className="h-[480px] w-full rounded-md border bg-muted"
              />
            )}

            <div>
              <Label className="mb-2 block">Detected fields</Label>
              <div className="flex flex-wrap gap-2">
                {doc.fields.map((f) => (
                  <Badge key={f.name} variant="secondary">
                    {f.label} <span className="ml-1 opacity-60">· {f.type}</span>
                  </Badge>
                ))}
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <h4 className="font-semibold">Send for signature</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="signer-name">Recipient name</Label>
                  <Input
                    id="signer-name"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Jane Doe"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signer-email">Recipient email</Label>
                  <Input
                    id="signer-email"
                    type="email"
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    placeholder="jane@example.com"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="msg">Message (optional)</Label>
                <Textarea
                  id="msg"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Hi Jane, please review and sign at your convenience."
                />
              </div>
              <Button onClick={send} disabled={sending} className="gap-2">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Sending…" : "Send for signature"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
