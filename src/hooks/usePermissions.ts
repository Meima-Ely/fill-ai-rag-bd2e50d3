// Role-based access control: pure permission map + hook backed by Supabase.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";

export type Permission =
  | "upload.document"
  | "document.send"
  | "rag.manage"
  | "team.invite"
  | "team.manage"
  | "billing.manage"
  | "workspace.delete";

const PERMISSIONS: Record<WorkspaceRole, Permission[]> = {
  owner: [
    "upload.document",
    "document.send",
    "rag.manage",
    "team.invite",
    "team.manage",
    "billing.manage",
    "workspace.delete",
  ],
  admin: [
    "upload.document",
    "document.send",
    "rag.manage",
    "team.invite",
    "team.manage",
  ],
  editor: ["upload.document", "document.send", "rag.manage"],
  viewer: [],
};

/** Pure permission check — used by the hook and by tests. */
export function roleCan(role: WorkspaceRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS[role]?.includes(permission) ?? false;
}

export interface UsePermissionsResult {
  role: WorkspaceRole | null;
  loading: boolean;
  can: (permission: Permission) => boolean;
}

export function usePermissions(workspaceId?: string | null): UsePermissionsResult {
  const [role, setRole] = useState<WorkspaceRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) {
        if (!cancelled) {
          setRole(null);
          setLoading(false);
        }
        return;
      }
      let q = supabase.from("workspace_members").select("role, workspace_id").eq("user_id", uid);
      if (workspaceId) q = q.eq("workspace_id", workspaceId);
      const { data } = await q.limit(1).maybeSingle();
      if (!cancelled) {
        setRole((data?.role as WorkspaceRole) ?? null);
        setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  return {
    role,
    loading,
    can: (permission) => roleCan(role, permission),
  };
}
