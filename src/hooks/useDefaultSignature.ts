import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type SavedSignature = {
  id: string;
  data_url: string;
  kind: string;
  is_default: boolean;
  created_at: string;
};

export function useDefaultSignature() {
  const { user } = useAuth();
  const [signature, setSignature] = useState<SavedSignature | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setSignature(null); setLoading(false); return; }
    const { data } = await supabase
      .from("user_signatures")
      .select("id, data_url, kind, is_default, created_at")
      .eq("user_id", user.id)
      .eq("is_default", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setSignature(data as SavedSignature | null);
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!signature || !user) return;
    await supabase.from("user_signatures").delete().eq("id", signature.id);
    setSignature(null);
  };

  return { signature, loading, reload: load, remove };
}

export async function saveDefaultSignature(userId: string, kind: string, dataUrl: string) {
  await supabase.from("user_signatures")
    .update({ is_default: false })
    .eq("user_id", userId)
    .eq("is_default", true);
  const { data, error } = await supabase.from("user_signatures").insert({
    user_id: userId, kind, data_url: dataUrl, is_default: true,
  }).select().single();
  if (error) throw error;
  return data;
}
