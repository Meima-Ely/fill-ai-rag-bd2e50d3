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
  async function updateStampAndSave(patch: Partial<NonNullable<BrandConfig["stamp"]>>) {
    const next = { ...brand, stamp: { ...(brand.stamp || {}), ...patch } };
    setBrand(next);
    try { await save(next); toast.success("Tampon mis à jour"); }
    catch (e: any) { toast.error(e.message || "Échec de l'enregistrement"); }
  }

  async function onStampImage(file: File) {
    setStampUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Non connecté");
      const ext = file.name.split(".").pop() || "png";
      const path = `${u.user.id}/stamp-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("brand-assets").getPublicUrl(path);
      updateStamp({ image_url: data.publicUrl });
      toast.success("Image du tampon téléversée");
    } catch (e: any) {
      toast.error(e.message || "Échec du téléversement");
    } finally {
      setStampUploading(false);
    }
  }

  async function onLogo(file: File) {
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Non connecté");
      const ext = file.name.split(".").pop() || "png";
      const path = `${u.user.id}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("brand-assets").getPublicUrl(path);
      update("logo_url", data.publicUrl);
      toast.success("Logo téléversé");
    } catch (e: any) {
      toast.error(e.message || "Échec du téléversement");
    } finally {
      setUploading(false);
    }
  }

  async function onSave() {
    setSaving(true);
    try { await save(brand); toast.success("Marque enregistrée"); }
    catch (e: any) { toast.error(e.message || "Échec de l'enregistrement"); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="p-6 text-muted-foreground">Chargement…</div>;

  const previewInner = `<p>Bonjour {{recipient}},</p><p>Vous trouverez ci-joint le document pour relecture. Faites-moi savoir si vous avez des questions.</p><p>Cordialement,<br/>${brand.company_name || "Votre équipe"}</p>`;
  const previewHtml = renderBrandedEmailHtml(previewInner, brand);

  return (
    <div className="pb-24">
      <PageHeader title="Configuration de la marque" description="Logo, couleurs et infos d'entreprise appliqués aux e-mails générés par l'IA." />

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
                  <span className="flex items-center"><ImagePlus className="mr-2 h-5 w-5" />Téléverser un logo</span>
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
              <ColorField label="Principale" value={brand.primary_color || "#0070e8"} onChange={(v) => update("primary_color", v)} />
              <ColorField label="Secondaire" value={brand.secondary_color || "#FFA500"} onChange={(v) => update("secondary_color", v)} />
              <ColorField label="Texte" value={brand.text_color || "#111111"} onChange={(v) => update("text_color", v)} />
            </div>

            <div className="space-y-2">
              <Label>Police</Label>
              <Select value={brand.font_family} onValueChange={(v) => update("font_family", v)}>
                <SelectTrigger><SelectValue placeholder="Choisir une police" /></SelectTrigger>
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
              <Field label="SIRET / N° registre de commerce" value={brand.siret} onChange={(v) => update("siret", v)} />
              <div className="space-y-2">
                <Label>Legal mentions</Label>
                <Textarea rows={2} value={brand.legal_mentions || ""} onChange={(e) => update("legal_mentions", e.target.value)} />
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Réseaux sociaux</h4>
              <div className="grid grid-cols-2 gap-3">
                <Field label="LinkedIn" value={brand.social_links?.linkedin} onChange={(v) => updateSocial("linkedin", v)} />
                <Field label="Twitter" value={brand.social_links?.twitter} onChange={(v) => updateSocial("twitter", v)} />
                <Field label="Instagram" value={brand.social_links?.instagram} onChange={(v) => updateSocial("instagram", v)} />
                <Field label="Facebook" value={brand.social_links?.facebook} onChange={(v) => updateSocial("facebook", v)} />
              </div>
            </div>

            <Button onClick={onSave} disabled={saving} className="w-full">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Enregistrer la marque
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <Label>Aperçu de l'e-mail</Label>
            <div className="mt-2 overflow-auto rounded-lg border border-border bg-muted/30">
              <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center text-base font-semibold">
                  <Pen className="mr-2 h-4 w-4" /> Ma signature
                </h3>
                <p className="text-xs text-muted-foreground">
                  Dessine, tape ou téléverse ta signature personnelle. Elle sera réutilisée automatiquement pour signer tes documents.
                </p>
              </div>
            </div>
            <div className="flex h-32 items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/30">
              {signature ? (
                <img src={signature.data_url} alt="Signature enregistrée" className="max-h-24 object-contain" />
              ) : (
                <span className="text-sm text-muted-foreground">Aucune signature enregistrée</span>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setPadOpen(true)} disabled={!user}>
                <Pen className="mr-2 h-4 w-4" />
                {signature ? "Remplacer la signature" : "Créer une signature"}
              </Button>
              {signature && (
                <Button variant="ghost" onClick={async () => { await removeSig(); toast.success("Signature supprimée"); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center text-base font-semibold">
                  <Stamp className="mr-2 h-4 w-4" /> Cachet d'entreprise
                </h3>
                <p className="text-xs text-muted-foreground">
                  Appliqué automatiquement aux champs nommés « Signature Entreprise » sur les PDF signés.
                </p>
              </div>
              <Switch
                checked={!!brand.stamp?.enabled}
                onCheckedChange={(v) => updateStampAndSave({ enabled: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Forme</Label>
                <Select
                  value={brand.stamp?.shape || "round"}
                  onValueChange={(v) => updateStamp({ shape: v as "round" | "rect" })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="round">Ronde</SelectItem>
                    <SelectItem value="rect">Rectangle</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <ColorField
                label="Couleur du cachet"
                value={brand.stamp?.color || brand.primary_color || "#0070e8"}
                onChange={(v) => updateStamp({ color: v })}
              />
            </div>

            <Field
              label="Texte du cachet (optionnel, par défaut le nom de l'entreprise)"
              value={brand.stamp?.text}
              onChange={(v) => updateStamp({ text: v })}
            />

            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={brand.stamp?.show_logo ?? true}
                  onChange={(e) => updateStamp({ show_logo: e.target.checked })}
                />
                Inclure le logo
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={brand.stamp?.show_company_name ?? true}
                  onChange={(e) => updateStamp({ show_company_name: e.target.checked })}
                />
                Inclure le nom de l'entreprise
              </label>
            </div>

            <div>
              <Label className="text-xs">Image personnalisée du cachet (optionnel, prioritaire)</Label>
              <div
                onClick={() => stampRef.current?.click()}
                className="mt-1 flex h-32 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/30 text-muted-foreground hover:bg-muted/50"
              >
                {stampUploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : brand.stamp?.image_url ? (
                  <img src={brand.stamp.image_url} alt="cachet" className="max-h-24" />
                ) : (
                  <span className="flex items-center"><ImagePlus className="mr-2 h-5 w-5" />Téléverser une image de cachet</span>
                )}
              </div>
              <input
                ref={stampRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && onStampImage(e.target.files[0])}
              />
              {brand.stamp?.image_url && (
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => updateStamp({ image_url: undefined })}>
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Retirer l'image
                </Button>
              )}
            </div>

            <StampPreview brand={brand} />
          </CardContent>
        </Card>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/95 p-3 backdrop-blur md:left-64">
        <div className="mx-auto flex max-w-5xl justify-end">
          <Button onClick={onSave} disabled={saving} size="lg">
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Enregistrer la marque
          </Button>
        </div>
      </div>

      <SignaturePad
        open={padOpen}
        onOpenChange={setPadOpen}
        saveToProfile
        onAdopt={() => { reloadSig(); }}
      />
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

function StampPreview({ brand }: { brand: BrandConfig }) {
  const stamp = brand.stamp || {};
  const color = stamp.color || brand.primary_color || "#0070e8";
  const text = stamp.text || brand.company_name || "Entreprise";
  const round = (stamp.shape || "round") === "round";

  if (stamp.image_url) {
    return (
      <div className="mt-2">
        <Label className="text-xs">Aperçu</Label>
        <div className="mt-1 flex h-36 items-center justify-center rounded-lg border bg-background">
          <img src={stamp.image_url} alt="aperçu cachet" className="max-h-28" />
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2">
      <Label className="text-xs">Aperçu</Label>
      <div className="mt-1 flex h-36 items-center justify-center rounded-lg border bg-background">
        <div
          className={
            "flex flex-col items-center justify-center p-3 text-center " +
            (round ? "h-28 w-28 rounded-full" : "h-24 w-44 rounded")
          }
          style={{ border: `3px solid ${color}`, color }}
        >
          {(stamp.show_logo ?? true) && brand.logo_url && (
            <img src={brand.logo_url} alt="" className="mb-1 max-h-8 object-contain" />
          )}
          {(stamp.show_company_name ?? true) && (
            <div className="text-xs font-bold uppercase leading-tight">{text}</div>
          )}
        </div>
      </div>
    </div>
  );
}
