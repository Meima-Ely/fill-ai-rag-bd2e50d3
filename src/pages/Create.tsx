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
  { id: "contract", label: "Contrat" },
  { id: "nda", label: "NDA" },
  { id: "invoice", label: "Facture" },
  { id: "letter", label: "Lettre" },
  { id: "custom", label: "Personnalisé" },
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
      toast.error("Décris ton document avec un peu plus de détails.");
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
      toast.success("Modèle généré.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec de la génération du modèle");
    } finally {
      setGenerating(false);
    }
  }

  async function send() {
    if (!doc) return;
    if (!signerEmail || !signerName) {
      toast.error("Le nom et l'e-mail du destinataire sont requis.");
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
      toast.success(`Envoyé à ${signerEmail}`);
      setSignerName("");
      setSignerEmail("");
      setMessage("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Échec de l'envoi");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Créer"
        description="Décris ce qu'il te faut. L'IA génère un PDF à remplir que tu peux envoyer pour signature."
      />

      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="space-y-2">
            <Label>Type de modèle</Label>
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
            <Label htmlFor="prompt">Décris ton document</Label>
            <Textarea
              id="prompt"
              rows={5}
              placeholder="ex. NDA mutuel entre Acme Inc. et un prestataire indépendant pour une mission de 12 mois couvrant la roadmap produit et les données clients."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <Button onClick={generate} disabled={generating} className="gap-2">
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? "Génération…" : "Générer un PDF à remplir"}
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
                    {doc.fields.length} champ{doc.fields.length === 1 ? "" : "s"} à remplir
                  </p>
                </div>
              </div>
              {doc.signed_url && (
                <Button variant="outline" size="sm" asChild className="gap-2">
                  <a href={doc.signed_url} target="_blank" rel="noopener noreferrer">
                    <Download className="h-4 w-4" />
                    Aperçu PDF
                  </a>
                </Button>
              )}
            </div>

            {doc.signed_url && (
              <iframe
                title="Aperçu PDF"
                src={doc.signed_url}
                className="h-[480px] w-full rounded-md border bg-muted"
              />
            )}

            <div>
              <Label className="mb-2 block">Champs détectés</Label>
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
              <h4 className="font-semibold">Envoyer pour signature</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="signer-name">Nom du destinataire</Label>
                  <Input
                    id="signer-name"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Marie Dupont"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signer-email">E-mail du destinataire</Label>
                  <Input
                    id="signer-email"
                    type="email"
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    placeholder="marie@exemple.com"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="msg">Message (optionnel)</Label>
                <Textarea
                  id="msg"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Bonjour Marie, merci de relire et signer dès que possible."
                />
              </div>
              <Button onClick={send} disabled={sending} className="gap-2">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Envoi…" : "Envoyer pour signature"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
