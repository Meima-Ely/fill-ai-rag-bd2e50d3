import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, RefreshCw, Trash2, Save, Loader2, Plus, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { SubscriptionCard } from "@/components/SubscriptionCard";

type WS = { id: string; name: string | null; plan: string; api_key: string; logo_url: string | null };

const PLAN_VARIANT: Record<string, "default" | "secondary" | "outline"> = {
  free: "secondary", pro: "default", enterprise: "outline",
};

type McpToken = { id: string; label: string; token_prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export default function Workspace() {
  const [ws, setWs] = useState<WS | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([]);
  const [mcpLabel, setMcpLabel] = useState("");
  const [mcpCreating, setMcpCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);

  useEffect(() => { load(); }, []);
  useEffect(() => { if (ws) loadMcp(ws.id); }, [ws?.id]);

  async function loadMcp(workspaceId: string) {
    const { data } = await supabase
      .from("mcp_tokens")
      .select("id,label,token_prefix,created_at,last_used_at,revoked_at")
      .eq("workspace_id", workspaceId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false });
    setMcpTokens((data ?? []) as McpToken[]);
  }

  async function createMcpToken() {
    if (!ws) return;
    setMcpCreating(true);
    const { data, error } = await supabase.functions.invoke("generate-mcp-token", {
      body: { workspace_id: ws.id, label: mcpLabel || "MCP Token" },
    });
    setMcpCreating(false);
    if (error) { toast.error(error.message); return; }
    setNewToken((data as { token: string }).token);
    setMcpLabel("");
    loadMcp(ws.id);
  }

  async function revokeMcp(id: string) {
    const { error } = await supabase.from("mcp_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) toast.error(error.message); else { toast.success("Token revoked"); ws && loadMcp(ws.id); }
  }

  async function load() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    let { data, error } = await supabase
      .from("workspaces")
      .select("id,name,plan,api_key,logo_url")
      .eq("user_id", u.user.id)
      .maybeSingle();
    if (error) { toast.error(error.message); return; }
    if (!data) {
      // Try to find a workspace where the user is a member
      const { data: mem } = await supabase
        .from("workspace_members")
        .select("workspace_id")
        .eq("user_id", u.user.id)
        .limit(1)
        .maybeSingle();
      if (mem?.workspace_id) {
        const { data: shared } = await supabase
          .from("workspaces")
          .select("id,name,plan,api_key,logo_url")
          .eq("id", mem.workspace_id)
          .maybeSingle();
        data = shared ?? null;
      }
    }
    if (!data) {
      const { data: created, error: insErr } = await supabase
        .from("workspaces")
        .insert({ user_id: u.user.id, name: "My workspace" })
        .select("id,name,plan,api_key,logo_url")
        .single();
      if (insErr) { toast.error(insErr.message); return; }
      data = created;
    }
    if (!data) return;
    setWs(data);
    setName(data.name || "");
  }

  async function save() {
    if (!ws) return;
    setSaving(true);
    const { error } = await supabase.from("workspaces").update({ name }).eq("id", ws.id);
    setSaving(false);
    if (error) toast.error(error.message); else { toast.success("Saved"); setWs({ ...ws, name }); }
  }

  async function regenerateKey() {
    if (!ws) return;
    const newKey = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const { error } = await supabase.from("workspaces").update({ api_key: newKey }).eq("id", ws.id);
    if (error) toast.error(error.message);
    else { setWs({ ...ws, api_key: newKey }); toast.success("API key regenerated"); }
  }

  async function deleteWorkspace() {
    if (!ws) return;
    const { error } = await supabase.from("workspaces").delete().eq("id", ws.id);
    if (error) toast.error(error.message); else { toast.success("Workspace deleted"); load(); }
  }

  if (!ws) return <div className="p-6 text-muted-foreground">Loading…</div>;

  const masked = showKey ? ws.api_key : ws.api_key.slice(0, 6) + "•".repeat(20) + ws.api_key.slice(-4);

  return (
    <div className="space-y-6">
      <PageHeader title="Workspace Settings" description="General configuration for your workspace." />

      <Card>
        <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Workspace name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Plan</Label>
            <div><Badge variant={PLAN_VARIANT[ws.plan] || "secondary"} className="capitalize">{ws.plan}</Badge></div>
          </div>
          <div className="sm:col-span-2">
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save changes
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-6">
          <Label>API key</Label>
          <div className="flex gap-2">
            <Input value={masked} readOnly className="font-mono text-sm" />
            <Button variant="outline" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide" : "Show"}</Button>
            <Button variant="outline" onClick={() => { navigator.clipboard.writeText(ws.api_key); toast.success("Copied"); }}>
              <Copy className="h-4 w-4" />
            </Button>
            <Button variant="outline" onClick={regenerateKey}>
              <RefreshCw className="h-4 w-4 mr-2" /> Regenerate
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Use this key for programmatic access via the API.</p>
        </CardContent>
      </Card>

      <SubscriptionCard />

      <Card>
        <CardContent className="space-y-4 p-6">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> MCP Access</h3>
            <p className="text-sm text-muted-foreground">
              Generate tokens to connect FillAI to AI agents (Claude Desktop, Cursor, ChatGPT).
              <Link to="/docs/mcp" className="ml-1 underline">Read the docs</Link>.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Endpoint URL</Label>
            <div className="flex gap-2">
              <Input
                value="https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp"
                readOnly
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText("https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp");
                  toast.success("Copied");
                }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Use this URL in n8n, Claude Desktop, Cursor, or any MCP client. Do NOT use your app domain — that returns the web UI, not JSON-RPC.
            </p>
          </div>

          {newToken && (
            <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
              <p className="text-sm font-medium">Copy your token now — it won't be shown again.</p>
              <div className="flex gap-2">
                <Input value={newToken} readOnly className="font-mono text-xs" />
                <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(newToken); toast.success("Copied"); }}>
                  <Copy className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setNewToken(null)}>Dismiss</Button>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <Input placeholder="Token label (e.g. Claude Desktop)" value={mcpLabel} onChange={(e) => setMcpLabel(e.target.value)} />
            <Button onClick={createMcpToken} disabled={mcpCreating}>
              {mcpCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Generate token
            </Button>
          </div>

          {mcpTokens.length > 0 && (
            <div className="space-y-2">
              {mcpTokens.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                  <div>
                    <div className="font-medium">{t.label}</div>
                    <div className="text-xs text-muted-foreground font-mono">{t.token_prefix}…</div>
                    <div className="text-xs text-muted-foreground">
                      Created {new Date(t.created_at).toLocaleDateString()}
                      {t.last_used_at && ` · Last used ${new Date(t.last_used_at).toLocaleDateString()}`}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => revokeMcp(t.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardContent className="space-y-3 p-6">
          <h3 className="text-base font-semibold text-destructive">Danger zone</h3>
          <p className="text-sm text-muted-foreground">Permanently delete this workspace and all its data.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive"><Trash2 className="mr-2 h-4 w-4" />Delete workspace</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this workspace?</AlertDialogTitle>
                <AlertDialogDescription>This action cannot be undone. All members and invitations will be removed.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={deleteWorkspace} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  );
}
