import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search, FileText, Download, Trash2, Loader2, BellRing, CheckCircle2, Clock, Eye, AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/hooks/useLang";
import { texts } from "@/i18n/app";

type SigReq = {
  id: string;
  document_id: string;
  signer_name: string | null;
  signer_email: string | null;
  status: string;
  signed_pdf_path: string | null;
  signed_at: string | null;
  created_at: string;
};

type Doc = {
  id: string;
  name: string;
  status: string;
  fields_total: number;
  fields_filled: number;
  size_bytes: number;
  file_path: string;
  created_at: string;
  signed_pdf_path?: string | null;
  sig?: SigReq | null;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  ready: "default", filled: "default", uploaded: "secondary",
  processing: "outline", error: "destructive",
};

export default function Documents() {
  const { lang } = useLang();
  const T = texts(lang);
  const L = T.docs;
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [remindingId, setRemindingId] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("documents")
      .select("id,name,status,fields_total,fields_filled,size_bytes,file_path,created_at")
      .order("created_at", { ascending: false });
    if (error) { setLoading(false); toast.error(error.message); return; }
    const baseDocs = (data ?? []) as Doc[];

    // Dernière demande de signature de chaque document : signataire, statut, PDF signé
    const ids = baseDocs.map((d) => d.id);
    if (ids.length > 0) {
      const { data: sigs } = await supabase
        .from("signature_requests")
        .select("id, document_id, signer_name, signer_email, status, signed_pdf_path, signed_at, created_at")
        .in("document_id", ids)
        .order("created_at", { ascending: false });
      const latest = new Map<string, SigReq>();
      const signedPdf = new Map<string, string>();
      for (const s of (sigs ?? []) as SigReq[]) {
        if (!latest.has(s.document_id)) latest.set(s.document_id, s);
        if (s.status === "signed" && s.signed_pdf_path && !signedPdf.has(s.document_id)) {
          signedPdf.set(s.document_id, s.signed_pdf_path);
        }
      }
      for (const d of baseDocs) {
        d.sig = latest.get(d.id) ?? null;
        d.signed_pdf_path = signedPdf.get(d.id) ?? null;
      }
    }
    setLoading(false);
    setDocs(baseDocs);
  }

  async function remove(d: Doc) {
    if (!confirm(L.confirmDelete(d.name))) return;
    const { error } = await supabase.from("documents").delete().eq("id", d.id);
    if (error) toast.error(error.message);
    else { toast.success(L.deleted); setDocs((xs) => xs.filter((x) => x.id !== d.id)); }
  }

  async function download(d: Doc) {
    const path = d.signed_pdf_path || d.file_path;
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60);
    if (error || !data) { toast.error(error?.message || L.downloadFailed); return; }
    window.open(data.signedUrl, "_blank");
  }

  async function remind(s: SigReq) {
    setRemindingId(s.id);
    try {
      const { error } = await supabase.functions.invoke("resend-signature", { body: { request_id: s.id } });
      if (error) throw error;
      toast.success(L.reminded);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRemindingId(null);
    }
  }

  const sigBadge = (status: string) => {
    if (status === "signed") {
      return (
        <Badge className="gap-1 bg-green-600 text-white hover:bg-green-600">
          <CheckCircle2 className="h-3 w-3" />{T.sig.signed}
        </Badge>
      );
    }
    if (status === "expired" || status === "declined") {
      return <Badge variant="destructive" className="gap-1"><AlertCircle className="h-3 w-3" />{T.sig[status]}</Badge>;
    }
    if (status === "viewed") {
      return <Badge variant="secondary" className="gap-1"><Eye className="h-3 w-3" />{T.sig.viewed}</Badge>;
    }
    return (
      <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-600">
        <Clock className="h-3 w-3" />{T.sig.pending}
      </Badge>
    );
  };

  const filtered = useMemo(
    () => docs.filter((d) => d.name.toLowerCase().includes(q.toLowerCase())),
    [docs, q]
  );

  const dateFmt = (iso: string) =>
    new Date(iso).toLocaleString(lang === "ar" ? "ar-SA-u-nu-latn" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div>
      <PageHeader title={L.title} description={L.subtitle} />

      <Card>
        <CardContent className="p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder={L.search} className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Link to="/upload"><Button>{L.upload}</Button></Link>
          </div>

          {loading ? (
            <div className="flex items-center justify-center p-10 text-sm text-muted-foreground">
              <Loader2 className="me-2 h-4 w-4 animate-spin" /> {L.loading}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              {docs.length === 0 ? L.empty : L.noMatch}
            </div>
          ) : (
            <div className="divide-y rounded-md border">
              {filtered.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-4 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{d.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {dateFmt(d.created_at)} · <span dir="ltr">{(d.size_bytes / 1024).toFixed(1)} KB</span>
                        {d.fields_total > 0 && ` · ${L.fields(d.fields_filled, d.fields_total)}`}
                      </div>
                      {d.sig && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          ✍️ {L.signer} : <span className="font-medium text-foreground">{d.sig.signer_name || "—"}</span>
                          {d.sig.signer_email && <span dir="ltr"> ({d.sig.signer_email})</span>}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {d.sig
                      ? sigBadge(d.sig.status)
                      : <Badge variant={STATUS_VARIANT[d.status] || "secondary"}>{T.status[d.status] ?? d.status}</Badge>}
                    {d.sig && d.sig.status !== "signed" && d.sig.status !== "expired" && d.sig.status !== "declined" && (
                      <Button variant="outline" size="sm" onClick={() => remind(d.sig!)} disabled={remindingId === d.sig.id}>
                        {remindingId === d.sig.id
                          ? <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
                          : <BellRing className="me-1.5 h-3.5 w-3.5" />}
                        {L.remind}
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" onClick={() => download(d)} title={d.signed_pdf_path ? L.downloadSigned : L.download}>
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => remove(d)} title={L.delete}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
