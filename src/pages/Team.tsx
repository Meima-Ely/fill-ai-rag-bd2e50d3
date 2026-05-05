import { useEffect, useMemo, useState } from "react";
import { UserPlus, Send, X, Loader2, Mail, Check } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";

type Role = "owner" | "admin" | "editor" | "viewer";
type Member = { id: string; user_id: string; role: Role; joined_at: string; last_active_at: string };
type Invitation = { id: string; email: string; role: Role; status: string; created_at: string; last_sent_at: string };

const ROLE_VARIANT: Record<Role, "default" | "secondary" | "outline"> = {
  owner: "default", admin: "default", editor: "secondary", viewer: "outline",
};

const PERMISSIONS: { permission: string; owner: boolean; admin: boolean; editor: boolean; viewer: boolean }[] = [
  { permission: "View documents", owner: true, admin: true, editor: true, viewer: true },
  { permission: "Upload & fill documents", owner: true, admin: true, editor: true, viewer: false },
  { permission: "Manage knowledge base", owner: true, admin: true, editor: true, viewer: false },
  { permission: "Invite members", owner: true, admin: true, editor: false, viewer: false },
  { permission: "Manage billing & workspace", owner: true, admin: false, editor: false, viewer: false },
  { permission: "Delete workspace", owner: true, admin: false, editor: false, viewer: false },
];

export default function Team() {
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => { (async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setLoading(false); return; }
    const { data: ws } = await supabase
      .from("workspaces")
      .select("id")
      .eq("user_id", u.user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    let wsId = ws?.id;
    if (!wsId) {
      const { data: mem } = await supabase
        .from("workspace_members")
        .select("workspace_id")
        .eq("user_id", u.user.id)
        .limit(1)
        .maybeSingle();
      wsId = mem?.workspace_id;
    }
    if (!wsId) { setLoading(false); return; }
    setWorkspaceId(wsId);
    await refresh(wsId);
    setLoading(false);
  })(); }, []);

  async function refresh(wsId: string) {
    const [{ data: m }, { data: inv }] = await Promise.all([
      supabase.from("workspace_members").select("*").eq("workspace_id", wsId).order("joined_at"),
      supabase.from("invitations").select("*").eq("workspace_id", wsId).order("created_at", { ascending: false }),
    ]);
    setMembers((m || []) as Member[]);
    setInvitations((inv || []) as Invitation[]);
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!workspaceId) return <div className="p-6 text-muted-foreground">Create a workspace first in Settings.</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Management"
        description="Invite members and assign roles."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><UserPlus className="mr-2 h-4 w-4" />Invite member</Button>
            </DialogTrigger>
            <InviteDialog workspaceId={workspaceId} onDone={() => { setOpen(false); refresh(workspaceId); }} />
          </Dialog>
        }
      />

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Last active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar className="h-8 w-8"><AvatarFallback>{m.user_id.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                      <div>
                        <div className="font-medium text-sm">User {m.user_id.slice(0, 8)}</div>
                        <div className="text-xs text-muted-foreground font-mono">{m.user_id}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><Badge variant={ROLE_VARIANT[m.role]} className="capitalize">{m.role}</Badge></TableCell>
                  <TableCell className="text-sm">{format(new Date(m.joined_at), "MMM d, yyyy")}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{format(new Date(m.last_active_at), "MMM d, yyyy")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6 space-y-3">
          <h3 className="text-base font-semibold flex items-center gap-2"><Mail className="h-4 w-4" />Pending invitations</h3>
          {invitations.filter((i) => i.status === "pending").length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending invitations.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.filter((i) => i.status === "pending").map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.email}</TableCell>
                    <TableCell><Badge variant={ROLE_VARIANT[i.role]} className="capitalize">{i.role}</Badge></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{format(new Date(i.last_sent_at), "MMM d")}</TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button variant="outline" size="sm" onClick={async () => {
                        const { error } = await supabase.functions.invoke("send-invitation", { body: { invitation_id: i.id } });
                        if (error) toast.error(error.message); else { toast.success("Invitation resent"); refresh(workspaceId); }
                      }}><Send className="h-3 w-3 mr-1" />Resend</Button>
                      <Button variant="ghost" size="sm" onClick={async () => {
                        const { error } = await supabase.from("invitations").update({ status: "revoked" }).eq("id", i.id);
                        if (error) toast.error(error.message); else { toast.success("Revoked"); refresh(workspaceId); }
                      }}><X className="h-3 w-3 mr-1" />Revoke</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h3 className="text-base font-semibold mb-3">Role permissions</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Permission</TableHead>
                <TableHead className="text-center">Owner</TableHead>
                <TableHead className="text-center">Admin</TableHead>
                <TableHead className="text-center">Editor</TableHead>
                <TableHead className="text-center">Viewer</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PERMISSIONS.map((p) => (
                <TableRow key={p.permission}>
                  <TableCell className="text-sm">{p.permission}</TableCell>
                  {(["owner", "admin", "editor", "viewer"] as const).map((r) => (
                    <TableCell key={r} className="text-center">
                      {p[r] ? <Check className="inline h-4 w-4 text-primary" /> : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function InviteDialog({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [sending, setSending] = useState(false);

  async function send() {
    if (!email.includes("@")) { toast.error("Enter a valid email"); return; }
    setSending(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const { data: inv, error } = await supabase
        .from("invitations")
        .insert({ workspace_id: workspaceId, email: email.toLowerCase(), role, invited_by: u.user!.id })
        .select()
        .single();
      if (error) throw error;
      const { error: fnErr } = await supabase.functions.invoke("send-invitation", { body: { invitation_id: inv.id } });
      if (fnErr) throw fnErr;
      toast.success(`Invitation sent to ${email}`);
      setEmail("");
      onDone();
    } catch (e: any) {
      toast.error(e.message || "Failed to send");
    } finally { setSending(false); }
  }

  return (
    <DialogContent>
      <DialogHeader><DialogTitle>Invite a teammate</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-2">
          <Label>Email</Label>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alice@example.com" />
        </div>
        <div className="space-y-2">
          <Label>Role</Label>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="editor">Editor</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={send} disabled={sending}>
          {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Send invitation
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
