import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search, FileText, Download, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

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
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  ready: "default", filled: "default", uploaded: "secondary",
  processing: "outline", error: "destructive",
};

export default function Documents() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("documents")
      .select("id,name,status,fields_total,fields_filled,size_bytes,file_path,created_at")
      .order("created_at", { ascending: false });
    if (error) { setLoading(false); toast.error(error.message); return; }
    const baseDocs = (data ?? []) as Doc[];

    // Attach the most recent signed PDF path per document, if any.
    const ids = baseDocs.map((d) => d.id);
    if (ids.length > 0) {
      const { data: sigs } = await supabase
        .from("signature_requests")
        .select("document_id, signed_pdf_path, signed_at")
        .in("document_id", ids)
        .eq("status", "signed")
        .not("signed_pdf_path", "is", null)
        .order("signed_at", { ascending: false });
      const byDoc = new Map<string, string>();
      for (const s of sigs ?? []) {
        if (!byDoc.has(s.document_id) && s.signed_pdf_path) {
          byDoc.set(s.document_id, s.signed_pdf_path);
        }
      }
      for (const d of baseDocs) {
        d.signed_pdf_path = byDoc.get(d.id) ?? null;
      }
    }
    setLoading(false);
    setDocs(baseDocs);
  }

  async function remove(d: Doc) {
    if (!confirm(`Supprimer « ${d.name} » ?`)) return;
    const { error } = await supabase.from("documents").delete().eq("id", d.id);
    if (error) toast.error(error.message);
    else { toast.success("Supprimé"); setDocs((xs) => xs.filter((x) => x.id !== d.id)); }
  }

  async function download(d: Doc) {
    const path = d.signed_pdf_path || d.file_path;
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60);
    if (error || !data) { toast.error(error?.message || "Échec du téléchargement"); return; }
    window.open(data.signedUrl, "_blank");
  }

  const filtered = useMemo(
    () => docs.filter((d) => d.name.toLowerCase().includes(q.toLowerCase())),
    [docs, q]
  );

  return (
    <div>
      <PageHeader title="Documents" description="Historique de tous les documents traités dans cet espace de travail." />

      <Card>
        <CardContent className="p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Rechercher des documents…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Link to="/upload"><Button>Téléverser</Button></Link>
          </div>

          {loading ? (
            <div className="flex items-center justify-center p-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Chargement…
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              {docs.length === 0 ? "Aucun document pour le moment." : "Aucun document ne correspond à ta recherche."}
            </div>
          ) : (
            <div className="divide-y rounded-md border">
              {filtered.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-4 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{d.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(d.created_at).toLocaleString()} · {(d.size_bytes / 1024).toFixed(1)} KB
                        {d.fields_total > 0 && ` · ${d.fields_filled}/${d.fields_total} champs`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_VARIANT[d.status] || "secondary"} className="capitalize">{d.status}</Badge>
                    {d.signed_pdf_path && (
                      <Badge variant="default" className="bg-green-600 hover:bg-green-600">Signé</Badge>
                    )}
                    <Button variant="ghost" size="icon" onClick={() => download(d)} title={d.signed_pdf_path ? "Télécharger le document signé" : "Télécharger"}>
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => remove(d)} title="Supprimer">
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
