import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type BrandConfig = {
  logo_url?: string;
  primary_color?: string;
  secondary_color?: string;
  text_color?: string;
  font_family?: string;
  company_name?: string;
  address?: string;
  phone?: string;
  website?: string;
  siret?: string;
  legal_mentions?: string;
  social_links?: { linkedin?: string; twitter?: string; instagram?: string; facebook?: string };
  stamp?: {
    enabled?: boolean;
    image_url?: string;
    show_company_name?: boolean;
    show_logo?: boolean;
    shape?: "round" | "rect";
    color?: string;
    text?: string;
  };
};

export const DEFAULT_BRAND: BrandConfig = {
  primary_color: "#0070e8",
  secondary_color: "#FFA500",
  text_color: "#111111",
  font_family: "Inter",
  company_name: "",
  social_links: {},
};

export function useBrand() {
  const [brand, setBrand] = useState<BrandConfig>(DEFAULT_BRAND);
  const [loading, setLoading] = useState(true);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) { setLoading(false); return; }
      const { data } = await supabase.from("workspaces").select("*").eq("user_id", u.user.id).maybeSingle();
      if (data) {
        setWorkspaceId(data.id);
        setBrand({ ...DEFAULT_BRAND, ...(data.brand_config as BrandConfig) });
      }
      setLoading(false);
    })();
  }, []);

  async function save(next: BrandConfig) {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error("Not signed in");
    if (workspaceId) {
      const { error } = await supabase.from("workspaces").update({ brand_config: next as any }).eq("id", workspaceId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase
        .from("workspaces")
        .insert({ user_id: u.user.id, brand_config: next as any })
        .select()
        .single();
      if (error) throw error;
      setWorkspaceId(data.id);
    }
    setBrand(next);
  }

  return { brand, setBrand, save, loading, workspaceId };
}

export function renderBrandedEmailHtml(inner: string, brand: BrandConfig): string {
  const primary = brand.primary_color || "#0070e8";
  const text = brand.text_color || "#111111";
  const font = brand.font_family || "Inter, sans-serif";
  const logo = brand.logo_url || "";
  const company = brand.company_name || "";
  const address = brand.address || "";
  const phone = brand.phone || "";
  const website = brand.website || "";
  const legal = brand.legal_mentions || "";
  const socials = brand.social_links || {};
  const socialLinks = Object.entries(socials)
    .filter(([, v]) => v)
    .map(([k, v]) => `<a href="${v}" style="color:#fff;margin:0 6px;text-decoration:none">${k}</a>`)
    .join("");
  return `<div style="font-family:${font};background:#f4f5f7;padding:16px">
  <div style="max-width:600px;margin:auto;background:#fff;border-radius:8px;overflow:hidden">
    <div style="background:${primary};padding:20px;color:#fff">
      ${logo ? `<img src="${logo}" alt="${company}" style="max-height:40px;vertical-align:middle"/>` : ""}
      <span style="font-weight:600;font-size:18px;margin-left:${logo ? "12px" : "0"};vertical-align:middle">${company}</span>
    </div>
    <div style="padding:24px;color:${text};font-size:14px;line-height:1.6">${inner}</div>
    <div style="background:${primary};padding:16px;color:#fff;font-size:12px;text-align:center">
      <div>${company}${address ? " • " + address : ""}</div>
      <div>${phone ? phone + " • " : ""}${website ? `<a href="${website}" style="color:#fff">${website}</a>` : ""}</div>
      ${socialLinks ? `<div style="margin-top:8px">${socialLinks}</div>` : ""}
      ${legal ? `<div style="margin-top:8px;opacity:.85">${legal}</div>` : ""}
    </div>
  </div>
</div>`;
}
