import { useEffect, useMemo, useState } from "react";
import { Loader2, Plug, CheckCircle2, AlertCircle, Settings2, Send, ExternalLink, Mail, HardDrive, FileText, BookOpen, Hash, Table as TableIcon } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";

type Provider = "gmail" | "google_drive" | "google_docs" | "notion" | "slack" | "airtable";

type ConnectorRow = {
  id: string;
  provider: Provider;
  status: string;
  config: Record<string, any>;
  last_sync_at: string | null;
  last_error: string | null;
  error_count: number;
};

type Meta = {
  id: Provider;
  name: string;
  description: string;
  icon: any;
  permissions: string[];
  managed: boolean; // managed via Lovable connector (OAuth)
  configurable?: { key: string; label: string; placeholder?: string; type?: string }[];
};

const META: Meta[] = [
  { id: "gmail", name: "Gmail", description: "Envoie tes documents remplis directement depuis ton compte Gmail.", icon: Mail, permissions: ["envoi", "lecture des libellés"], managed: true },
  { id: "google_drive", name: "Google Drive", description: "Enregistre les PDF signés dans un dossier FillAI et partage un lien.", icon: HardDrive, permissions: ["lecture", "écriture"], managed: true },
  { id: "google_docs", name: "Google Docs", description: "Ouvre les fichiers .docx dans Google Docs après remplissage.", icon: FileText, permissions: ["lecture", "écriture"], managed: true },
  { id: "notion", name: "Notion", description: "Ajoute les métadonnées du document comme une ligne dans une base Notion.", icon: BookOpen, permissions: ["lecture", "écriture des bases"], managed: true,
    configurable: [
      { key: "database_id", label: "ID de la base", placeholder: "ID Notion à 32 caractères" },
    ] },
  { id: "slack", name: "Slack", description: "Envoie des notifications via webhook entrant (sans OAuth).", icon: Hash, permissions: ["envoi"], managed: false,
    configurable: [
      { key: "webhook_url", label: "URL du webhook", placeholder: "https://hooks.slack.com/services/..." },
    ] },
  { id: "airtable", name: "Airtable", description: "Pousse les valeurs des champs vers une table Airtable.", icon: TableIcon, permissions: ["écriture"], managed: false,
    configurable: [
      { key: "api_key", label: "Jeton d'accès personnel", placeholder: "patXXXXXXXXXXXXXX", type: "password" },
      { key: "base_id", label: "ID de la base", placeholder: "appXXXXXXXXXXXXXX" },
      { key: "table_id", label: "Nom ou ID de la table", placeholder: "Documents" },
    ] },
];

export default function Connectors() {
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [rows, setRows] = useState<ConnectorRow[]>([]);
  const [env, setEnv] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [configFor, setConfigFor] = useState<Meta | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  useEffect(() => { (async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setLoading(false); return; }
    const { data: ws } = await supabase
      .from("workspaces").select("id").eq("user_id", u.user.id).limit(1).maybeSingle();
    let wsId = ws?.id;
    if (!wsId) {
      const { data: m } = await supabase.from("workspace_members").select("workspace_id")
        .eq("user_id", u.user.id).limit(1).maybeSingle();
      wsId = m?.workspace_id;
    }
    if (!wsId) { setLoading(false); return; }
    setWorkspaceId(wsId);
    await Promise.all([refresh(wsId), refreshEnv()]);
    setLoading(false);
  })(); }, []);

  async function refresh(wsId: string) {
    const { data } = await supabase.from("workspace_connectors").select("*").eq("workspace_id", wsId);
    setRows((data || []) as ConnectorRow[]);
  }
  async function refreshEnv() {
    const { data } = await supabase.functions.invoke("connector-status", { body: {} });
    setEnv((data as any)?.env || {});
  }

  const byProvider = useMemo(() => Object.fromEntries(rows.map((r) => [r.provider, r])), [rows]);

  function isConnected(p: Meta): boolean {
    const row = byProvider[p.id];
    if (p.managed) return !!env[p.id] && (!!row || p.id === "google_docs" || p.id === "google_drive" || p.id === "gmail");
    return !!row && row.status === "connected";
  }

  async function saveConfig(p: Meta, config: Record<string, any>) {
    if (!workspaceId) return;
    const { data: u } = await supabase.auth.getUser();
    const existing = byProvider[p.id];
    if (existing) {
      const { error } = await supabase.from("workspace_connectors")
        .update({ config, status: "connected", last_error: null }).eq("id", existing.id);
      if (error) { toast.error(error.message); return; }
    } else {
      const { error } = await supabase.from("workspace_connectors")
        .insert({ workspace_id: workspaceId, provider: p.id, config, status: "connected", created_by: u.user!.id });
      if (error) { toast.error(error.message); return; }
    }
    toast.success(`${p.name} connecté`);
    setConfigFor(null);
    refresh(workspaceId);
  }

  async function disconnect(p: Meta) {
    if (!workspaceId) return;
    const row = byProvider[p.id];
    if (row) {
      await supabase.from("workspace_connectors").delete().eq("id", row.id);
    }
    toast.success(`${p.name} déconnecté`);
    refresh(workspaceId);
  }

  async function test(p: Meta) {
    setTesting(p.id);
    try {
      const { data, error } = await supabase.functions.invoke("test-connector", {
        body: { provider: p.id, config: byProvider[p.id]?.config || {} },
      });
      if (error) throw error;
      const ok = (data as any)?.ok;
      if (workspaceId) {
        const row = byProvider[p.id];
        const patch = ok
          ? { last_sync_at: new Date().toISOString(), last_error: null }
          : { last_error: (data as any)?.detail || "Échec", error_count: (row?.error_count || 0) + 1 };
        if (row) await supabase.from("workspace_connectors").update(patch).eq("id", row.id);
        await refresh(workspaceId);
      }
      ok ? toast.success(`${p.name} OK`) : toast.error(`${p.name} : ${(data as any)?.detail || "Échec"}`);
    } catch (e: any) {
      toast.error(e.message);
    } finally { setTesting(null); }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Chargement…</div>;
  if (!workspaceId) return <div className="p-6 text-muted-foreground">Crée d'abord un espace de travail.</div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Connecteurs" description="Connecte FillAI à tes outils préférés." />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {META.map((p) => {
          const row = byProvider[p.id];
          const connected = isConnected(p);
          return (
            <Card key={p.id} className="overflow-hidden">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <p.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold">{p.name}</h3>
                      <Badge variant={connected ? "default" : "secondary"} className="mt-1">
                        {connected ? <><CheckCircle2 className="mr-1 h-3 w-3" />Connecté</> : "Non connecté"}
                      </Badge>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{p.description}</p>
                <div className="flex flex-wrap gap-1">
                  {p.permissions.map((perm) => (
                    <Badge key={perm} variant="outline" className="text-xs">{perm}</Badge>
                  ))}
                </div>
                {row && (
                  <div className="space-y-1 text-xs text-muted-foreground border-t pt-2">
                    {row.last_sync_at && (
                      <div>Dernière synchro : {format(new Date(row.last_sync_at), "d MMM HH:mm", { locale: fr })}</div>
                    )}
                    {row.error_count > 0 && (
                      <div className="text-destructive flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" /> {row.error_count} erreur{row.error_count > 1 ? "s" : ""}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {p.managed ? (
                    <>
                      {!env[p.id] ? (
                        <Button size="sm" onClick={() => toast.info(`Demande à l'assistant Lovable de connecter ${p.name}.`)}>
                          <Plug className="mr-2 h-3 w-3" /> Connecter
                        </Button>
                      ) : (
                        <>
                          {p.configurable && (
                            <Button size="sm" variant="outline" onClick={() => setConfigFor(p)}>
                              <Settings2 className="mr-2 h-3 w-3" /> Configurer
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => disconnect(p)}>Déconnecter</Button>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {connected ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setConfigFor(p)}>
                            <Settings2 className="mr-2 h-3 w-3" /> Modifier la config
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => disconnect(p)}>Déconnecter</Button>
                        </>
                      ) : (
                        <Button size="sm" onClick={() => setConfigFor(p)}>
                          <Plug className="mr-2 h-3 w-3" /> Connecter
                        </Button>
                      )}
                    </>
                  )}
                  {connected && (
                    <Button size="sm" variant="outline" onClick={() => test(p)} disabled={testing === p.id}>
                      {testing === p.id ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Send className="mr-2 h-3 w-3" />}
                      Tester
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardContent className="p-5 text-sm text-muted-foreground space-y-1">
          <p className="flex items-center gap-2">
            <ExternalLink className="h-4 w-4" />
            Pour Gmail, Google Drive, Google Docs et Notion : demande à l'assistant Lovable de « connecter Gmail » (ou Drive / Notion). Une fois autorisé, la carte ici passera à <span className="text-foreground">Connecté</span>.
          </p>
        </CardContent>
      </Card>

      {configFor && (
        <ConfigDialog
          provider={configFor}
          initial={byProvider[configFor.id]?.config || {}}
          onClose={() => setConfigFor(null)}
          onSave={(c) => saveConfig(configFor, c)}
        />
      )}
    </div>
  );
}

function ConfigDialog({ provider, initial, onClose, onSave }: {
  provider: Meta; initial: Record<string, any>; onClose: () => void; onSave: (c: Record<string, any>) => void;
}) {
  const [vals, setVals] = useState<Record<string, any>>(initial);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Configurer {provider.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {provider.configurable?.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label>{f.label}</Label>
              <Input
                type={f.type || "text"}
                value={vals[f.key] || ""}
                onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}
                placeholder={f.placeholder}
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={() => onSave(vals)}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
