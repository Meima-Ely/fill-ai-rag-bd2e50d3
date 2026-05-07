import { useRef, useState } from "react";
import { ImagePlus, Loader2, Save, Pen, Trash2, Stamp } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useBrand, renderBrandedEmailHtml, type BrandConfig } from "@/hooks/useBrand";
import { SignaturePad } from "@/components/SignaturePad";
import { useDefaultSignature } from "@/hooks/useDefaultSignature";
import { useAuth } from "@/hooks/useAuth";

const FONTS = ["Inter", "DM Sans", "Roboto", "Open Sans", "Lato", "Montserrat", "Poppins", "Source Sans Pro", "Nunito", "Work Sans"];

export default function Brand() {
  const { brand, setBrand, save, loading } = useBrand();
  const { user } = useAuth();
  const { signature, reload: reloadSig, remove: removeSig } = useDefaultSignature();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [stampUploading, setStampUploading] = useState(false);
  const [padOpen, setPadOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);

  function update<K extends keyof BrandConfig>(key: K, value: BrandConfig[K]) {
    setBrand({ ...brand, [key]: value });
  }
  function updateSocial(key: keyof NonNullable<BrandConfig["social_links"]>, value: string) {
    setBrand({ ...brand, social_links: { ...(brand.social_links || {}), [key]: value } });
  }
  function updateStamp(patch: Partial<NonNullable<BrandConfig["stamp"]>>) {
    setBrand({ ...brand, stamp: { ...(brand.stamp || {}), ...patch } });
  }

  async function onStampImage(file: File) {
    setStampUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const ext = file.name.split(".").pop() || "png";
      const path = `${u.user.id}/stamp-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("brand-assets").getPublicUrl(path);
      updateStamp({ image_url: data.publicUrl });
      toast.success("Stamp image uploaded");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setStampUploading(false);
    }
  }

  async function onLogo(file: File) {
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const ext = file.name.split(".").pop() || "png";
      const path = `${u.user.id}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("brand-assets").getPublicUrl(path);
      update("logo_url", data.publicUrl);
      toast.success("Logo uploaded");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function onSave() {
    setSaving(true);
    try { await save(brand); toast.success("Brand saved"); }
    catch (e: any) { toast.error(e.message || "Save failed"); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  const previewInner = `<p>Hello {{recipient}},</p><p>Please find attached the document for your review. Let me know if you have any questions.</p><p>Best regards,<br/>${brand.company_name || "Your team"}</p>`;
  const previewHtml = renderBrandedEmailHtml(previewInner, brand);

  return (
    <div>
      <PageHeader title="Brand Configuration" description="Logo, colors and company info applied to AI-generated emails." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-5 p-6">
            <div>
              <Label>Logo</Label>
              <div
                onClick={() => fileRef.current?.click()}
                className="mt-2 flex h-32 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/30 text-muted-foreground hover:bg-muted/50"
              >
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : brand.logo_url ? (
                  <img src={brand.logo_url} alt="logo" className="max-h-24" />
                ) : (
                  <span className="flex items-center"><ImagePlus className="mr-2 h-5 w-5" />Upload logo</span>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onLogo(e.target.files[0])}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <ColorField label="Primary" value={brand.primary_color || "#0070e8"} onChange={(v) => update("primary_color", v)} />
              <ColorField label="Secondary" value={brand.secondary_color || "#FFA500"} onChange={(v) => update("secondary_color", v)} />
              <ColorField label="Text" value={brand.text_color || "#111111"} onChange={(v) => update("text_color", v)} />
            </div>

            <div className="space-y-2">
              <Label>Font family</Label>
              <Select value={brand.font_family} onValueChange={(v) => update("font_family", v)}>
                <SelectTrigger><SelectValue placeholder="Choose font" /></SelectTrigger>
                <SelectContent>
                  {FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Company info</h4>
              <Field label="Company name" value={brand.company_name} onChange={(v) => update("company_name", v)} />
              <Field label="Address" value={brand.address} onChange={(v) => update("address", v)} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phone" value={brand.phone} onChange={(v) => update("phone", v)} />
                <Field label="Website" value={brand.website} onChange={(v) => update("website", v)} />
              </div>
              <Field label="SIRET" value={brand.siret} onChange={(v) => update("siret", v)} />
              <div className="space-y-2">
                <Label>Legal mentions</Label>
                <Textarea rows={2} value={brand.legal_mentions || ""} onChange={(e) => update("legal_mentions", e.target.value)} />
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Social links</h4>
              <div className="grid grid-cols-2 gap-3">
                <Field label="LinkedIn" value={brand.social_links?.linkedin} onChange={(v) => updateSocial("linkedin", v)} />
                <Field label="Twitter" value={brand.social_links?.twitter} onChange={(v) => updateSocial("twitter", v)} />
                <Field label="Instagram" value={brand.social_links?.instagram} onChange={(v) => updateSocial("instagram", v)} />
                <Field label="Facebook" value={brand.social_links?.facebook} onChange={(v) => updateSocial("facebook", v)} />
              </div>
            </div>

            <Button onClick={onSave} disabled={saving} className="w-full">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save brand
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <Label>Email preview</Label>
            <div className="mt-2 overflow-auto rounded-lg border border-border bg-muted/30">
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value?: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input value={value || ""} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 p-1" />
    </div>
  );
}
