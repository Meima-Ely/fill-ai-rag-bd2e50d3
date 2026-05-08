import { useEffect, useState } from "react";
import { Loader2, Sparkles, Send, Mail, Paperclip, Bold, Italic, Link as LinkIcon } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useBrand, renderBrandedEmailHtml, type BrandConfig } from "@/hooks/useBrand";

type Field = { field_name?: string; label?: string; value?: string | null };

interface EmailComposerProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  documentId?: string;
  documentName?: string;
  documentType?: string;
  documentPath?: string;
  fields?: Field[];
  defaultRecipient?: string;
}

export function EmailComposer({
  open,
  onOpenChange,
  documentName,
  documentType,
  documentPath,
  fields = [],
  defaultRecipient = "",
}: EmailComposerProps) {
  const { brand } = useBrand();
  const [step, setStep] = useState<"generate" | "edit" | "send">("generate");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [subject, setSubject] = useState("");
  const [bodyInner, setBodyInner] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [to, setTo] = useState(defaultRecipient);
  const [attachPdf, setAttachPdf] = useState(true);
  const [recipientName, setRecipientName] = useState("");

  useEffect(() => {
    if (open) {
      setStep("generate");
      setSubject("");
      setBodyInner("");
      setBodyText("");
      setTo(defaultRecipient);
    }
  }, [open, defaultRecipient]);

  async function generate() {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-email-content", {
        body: {
          document_fields: fields,
          document_type: documentType || "document",
          brand_config: brand,
          recipient_name: recipientName,
        },
      });
      if (error) throw error;
      setSubject(data.subject);
      setBodyInner(data.body_html_inner || `<p>${data.body_text}</p>`);
      setBodyText(data.body_text || "");
      setStep("edit");
    } catch (e: any) {
      toast.error(e.message || "Échec de la génération");
    } finally {
      setLoading(false);
    }
  }

  async function send(provider: "resend" | "gmail") {
    if (!to.trim()) { toast.error("Ajoute un destinataire"); return; }
    setSending(true);
    try {
      const html = renderBrandedEmailHtml(bodyInner, brand as BrandConfig);
      const recipients = to.split(",").map((s) => s.trim()).filter(Boolean);
      const { data, error } = await supabase.functions.invoke("send-email", {
        body: {
          to: recipients,
          subject,
          html,
          text: bodyText,
          provider,
          from_name: brand.company_name || "FillAI",
          attachment: attachPdf && documentPath ? { path: documentPath, name: documentName || "document.pdf" } : null,
        },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error(JSON.stringify((data as any).error));
      toast.success(`E-mail envoyé via ${provider}`);
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Échec de l'envoi");
    } finally {
      setSending(false);
    }
  }

  function applyFormat(cmd: "bold" | "italic" | "createLink") {
    if (cmd === "createLink") {
      const url = prompt("Saisis l'URL");
      if (!url) return;
      document.execCommand(cmd, false, url);
    } else {
      document.execCommand(cmd, false);
    }
    const el = document.getElementById("email-editor");
    if (el) setBodyInner(el.innerHTML);
  }

  const previewHtml = renderBrandedEmailHtml(bodyInner || "<p>(vide)</p>", brand as BrandConfig);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Mail className="h-5 w-5" />Composer un e-mail</DialogTitle>
        </DialogHeader>

        {step === "generate" && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              L'IA va rédiger un objet et un corps d'e-mail à partir du contexte du document et de ta marque.
            </p>
            <div className="space-y-2">
              <Label>Nom du destinataire (optionnel)</Label>
              <Input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Jane Doe" />
            </div>
            <Button onClick={generate} disabled={loading} className="w-full">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              Générer avec l'IA
            </Button>
          </div>
        )}

        {step !== "generate" && (
          <Tabs value={step} onValueChange={(v) => setStep(v as any)}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="edit">Aperçu et édition</TabsTrigger>
              <TabsTrigger value="send">Envoyer</TabsTrigger>
            </TabsList>

            <TabsContent value="edit" className="space-y-3 pt-3">
              <div className="space-y-2">
                <Label>Objet</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Corps</Label>
                <div className="flex items-center gap-1 border-b pb-1">
                  <Button type="button" size="icon" variant="ghost" onClick={() => applyFormat("bold")}><Bold className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => applyFormat("italic")}><Italic className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => applyFormat("createLink")}><LinkIcon className="h-4 w-4" /></Button>
                </div>
                <div
                  id="email-editor"
                  contentEditable
                  suppressContentEditableWarning
                  className="min-h-[140px] rounded-md border border-input bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  dangerouslySetInnerHTML={{ __html: bodyInner }}
                  onBlur={(e) => setBodyInner((e.target as HTMLDivElement).innerHTML)}
                />
              </div>
              <div>
                <Label>Aperçu en direct</Label>
                <div className="mt-1 max-h-72 overflow-auto rounded-lg border bg-muted/30">
                  <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                </div>
              </div>
              <div className="flex justify-between">
                <Button variant="outline" onClick={generate} disabled={loading}>
                  {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  Régénérer
                </Button>
                <Button onClick={() => setStep("send")}>Continuer →</Button>
              </div>
            </TabsContent>

            <TabsContent value="send" className="space-y-3 pt-3">
              <div className="space-y-2">
                <Label>À (séparés par des virgules)</Label>
                <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="alice@example.com, bob@example.com" />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <div className="flex items-center gap-2 text-sm">
                  <Paperclip className="h-4 w-4" />
                  Joindre <span className="font-medium">{documentName || "document"}</span>
                </div>
                <Switch checked={attachPdf} onCheckedChange={setAttachPdf} />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button onClick={() => send("gmail")} disabled={sending} variant="outline">
                  {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Envoyer via Gmail
                </Button>
                <Button onClick={() => send("resend")} disabled={sending}>
                  {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  Envoyer via Resend
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Fermer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
