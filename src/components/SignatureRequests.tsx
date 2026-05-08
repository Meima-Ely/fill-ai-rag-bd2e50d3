import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import { Loader2, Mail, Send, Plus, Download, Clock, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface Row {
  id: string;
  signer_name: string;
  signer_email: string;
  status: string;
  signed_at: string | null;
  ip_address: string | null;
  last_sent_at: string;
  expires_at: string;
}

interface SignatureRequestsProps {
  documentId: string;
}

export function SignatureRequests({ documentId }: SignatureRequestsProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase
      .from("signature_requests")
      .select("id, signer_name, signer_email, status, signed_at, ip_address, last_sent_at, expires_at")
      .eq("document_id", documentId)
      .order("created_at", { ascending: false });
    setRows((data ?? []) as Row[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, [documentId]);

  const submit = async () => {
    if (!name.trim() || !email.trim()) return toast.error("Nom et e-mail requis");
    setSending(true);
    try {
      const { error } = await supabase.functions.invoke("create-signature-request", {
        body: {
          document_id: documentId,
          signer_name: name.trim(),
          signer_email: email.trim(),
          message: message.trim() || undefined,
          app_url: window.location.origin,
        },
      });
      if (error) throw error;
      toast.success("Invitation envoyée");
      setName(""); setEmail(""); setMessage("");
      setOpen(false);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  const resend = async (id: string) => {
    setResendingId(id);
    try {
      const { error } = await supabase.functions.invoke("resend-signature", {
        body: { request_id: id, app_url: window.location.origin },
      });
      if (error) throw error;
      toast.success("Rappel envoyé");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setResendingId(null);
    }
  };

  const statusBadge = (status: string) => {
    if (status === "signed")
      return <Badge className="bg-green-500/15 text-green-600 hover:bg-green-500/15">
        <CheckCircle2 className="mr-1 h-3 w-3" />Signé
      </Badge>;
    if (status === "expired")
      return <Badge variant="destructive"><AlertCircle className="mr-1 h-3 w-3" />Expiré</Badge>;
    if (status === "declined")
      return <Badge variant="destructive"><AlertCircle className="mr-1 h-3 w-3" />Refusé</Badge>;
    if (status === "viewed")
      return <Badge variant="secondary">Consulté</Badge>;
    return <Badge variant="outline"><Clock className="mr-1 h-3 w-3" />En attente</Badge>;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Signataires</h3>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-4 w-4" />Demander une signature
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Aucune demande de signature pour le moment.
        </p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Signataire</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Signé le</TableHead>
                <TableHead>IP</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="text-sm font-medium">{r.signer_name}</div>
                    <div className="text-xs text-muted-foreground">{r.signer_email}</div>
                  </TableCell>
                  <TableCell>{statusBadge(r.status)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.signed_at ? formatDistanceToNow(new Date(r.signed_at), { addSuffix: true, locale: fr }) : "—"}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.ip_address ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {r.status !== "signed" && r.status !== "expired" && (
                      <Button
                        size="sm" variant="ghost"
                        onClick={() => resend(r.id)} disabled={resendingId === r.id}
                      >
                        {resendingId === r.id
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <><Send className="mr-1 h-3.5 w-3.5" />Relancer</>
                        }
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Demander une signature</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nom du signataire</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>E-mail du signataire</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Message (optionnel)</Label>
              <Textarea
                rows={3} value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Un petit mot pour le signataire…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
            <Button onClick={submit} disabled={sending}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              Envoyer l'invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default SignatureRequests;
