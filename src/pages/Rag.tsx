import { useCallback, useEffect, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Plus, Search, Sparkles, Upload as UploadIcon, FileText,
  CheckCircle2, AlertCircle, Loader2, Trash2, X,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

type SourceType = "pdf" | "docx" | "xlsx" | "txt" | "json" | "csv";
type SourceStatus = "indexing" | "ready" | "error";

interface RagSourceRow {
  id: string;
  name: string;
  source_type: SourceType;
  tags: string[];
  status: SourceStatus;
  chunks_count: number;
  updated_at: string;
}

interface SearchResult {
  id: string;
  content: string;
  source_name: string;
  similarity: number;
}

interface ProfileRow {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  country: string | null;
  company: string | null;
  job_title: string | null;
  siret: string | null;
  tva_number: string | null;
  iban: string | null;
  company_legal_rep: string | null;
  company_address: string | null;
  company_email: string | null;
  company_phone: string | null;
  company_website: string | null;
  custom_fields: Record<string, string>;
  field_updated_at: Record<string, string>;
  updated_at: string;
}

type ProfileGroup = {
  label: string;
  category: string;
  fields: { key: keyof ProfileRow; label: string }[];
};

const PERSONAL_GROUPS: ProfileGroup[] = [
  {
    label: "Personnel",
    category: "identity",
    fields: [
      { key: "first_name", label: "Prénom" },
      { key: "last_name", label: "Nom" },
      { key: "email", label: "E-mail" },
      { key: "phone", label: "Téléphone" },
      { key: "job_title", label: "Poste" },
    ],
  },
  {
    label: "Adresse personnelle",
    category: "address",
    fields: [
      { key: "address", label: "Adresse" },
      { key: "city", label: "Ville" },
      { key: "postal_code", label: "Code postal" },
      { key: "country", label: "Pays" },
    ],
  },
  {
    label: "Financier",
    category: "financial",
    fields: [
      { key: "iban", label: "IBAN" },
      { key: "tva_number", label: "Numéro de TVA" },
    ],
  },
];

const COMPANY_GROUPS: ProfileGroup[] = [
  {
    label: "Entreprise",
    category: "company",
    fields: [
      { key: "company", label: "Nom entreprise" },
      { key: "company_legal_rep", label: "Représentant légal" },
      { key: "company_address", label: "Adresse entreprise" },
      { key: "siret", label: "SIRET" },
      { key: "company_email", label: "Email entreprise" },
      { key: "company_phone", label: "Téléphone entreprise" },
      { key: "company_website", label: "Site web" },
    ],
  },
];

const COVERAGE_CATEGORIES = [
  { key: "identity", label: "Identité", fields: ["first_name", "last_name", "email", "phone"] },
  { key: "address", label: "Adresse", fields: ["address", "city", "postal_code", "country"] },
  { key: "company", label: "Entreprise", fields: ["company", "company_legal_rep", "company_address", "siret", "company_email", "company_phone", "company_website"] },
  { key: "financial", label: "Financier", fields: ["iban", "tva_number"] },
];

const ACCEPTED = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "text/plain": [".txt"],
  "text/csv": [".csv"],
  "application/json": [".json"],
};

function detectType(name: string): SourceType {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["pdf", "docx", "xlsx", "txt", "csv", "json"].includes(ext)) return ext as SourceType;
  return "txt";
}

function highlight(text: string, tokens: string[]) {
  if (!tokens.length) return text;
  const safe = tokens.filter((t) => t.length > 1).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!safe.length) return text;
  const re = new RegExp(`(${safe.join("|")})`, "gi");
  return text.split(re).map((part, i) =>
    re.test(part)
      ? <mark key={i} className="rounded bg-accent/30 px-0.5 text-accent-foreground">{part}</mark>
      : <span key={i}>{part}</span>
  );
}

export default function Rag() {
  const { user } = useAuth();
  const [sources, setSources] = useState<RagSourceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);

  // Add source form
  const [file, setFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);

  // Search
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchTokens, setSearchTokens] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);

  // Profile
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [savedProfile, setSavedProfile] = useState<ProfileRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [customKey, setCustomKey] = useState("");
  const [customValue, setCustomValue] = useState("");

  const loadSources = useCallback(async () => {
    const { data } = await supabase
      .from("rag_sources")
      .select("*")
      .order("created_at", { ascending: false });
    setSources((data ?? []) as RagSourceRow[]);
    setLoading(false);
  }, []);

  const loadProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("user_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    const row = data
      ? (data as unknown as ProfileRow)
      : {
          user_id: user.id,
          first_name: null, last_name: null, email: user.email ?? null,
          phone: null, address: null, city: null, postal_code: null, country: null,
          company: null, job_title: null, siret: null, tva_number: null, iban: null,
          company_legal_rep: null, company_address: null, company_email: null,
          company_phone: null, company_website: null,
          custom_fields: {}, field_updated_at: {}, updated_at: new Date().toISOString(),
        };
    setProfile(row);
    setSavedProfile(row);
  }, [user]);

  useEffect(() => {
    loadSources();
    loadProfile();
  }, [loadSources, loadProfile]);

  // Realtime sources
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel("rag_sources_rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rag_sources", filter: `user_id=eq.${user.id}` },
        () => loadSources(),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, loadSources]);

  const onDrop = useCallback((files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) {
      toast.error("Fichier trop volumineux (20 Mo max)");
      return;
    }
    setFile(f);
    if (!sourceName) setSourceName(f.name.replace(/\.[^.]+$/, ""));
  }, [sourceName]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED,
    maxFiles: 1,
    multiple: false,
  });

  const resetAddForm = () => {
    setFile(null); setSourceName(""); setTagsInput("");
    setUploadPct(0); setUploading(false);
  };

  const handleAddSource = async () => {
    if (!file || !user || !sourceName.trim()) return;
    setUploading(true);
    setUploadPct(10);
    try {
      const ext = file.name.split(".").pop();
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("rag-sources")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      setUploadPct(50);

      const tags = tagsInput.split(",").map((t) => t.trim()).filter(Boolean);
      const { data: src, error: insErr } = await supabase
        .from("rag_sources")
        .insert({
          user_id: user.id,
          name: sourceName.trim(),
          source_type: detectType(file.name),
          tags,
          file_path: path,
          size_bytes: file.size,
          status: "indexing",
        })
        .select()
        .single();
      if (insErr) throw insErr;
      setUploadPct(75);

      // Trigger indexing (fire-and-forget)
      supabase.functions.invoke("index-rag", { body: { source_id: src.id } })
        .then(({ error }) => {
          if (error) {
            toast.error(`Échec de l'indexation : ${error.message}`);
          } else {
            toast.success("Source indexée");
          }
          loadSources();
        });

      setUploadPct(100);
      toast.success("Source téléversée — indexation lancée");
      setAddOpen(false);
      resetAddForm();
      loadSources();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg);
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("rag_sources").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Source supprimée");
    loadSources();
  };

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    const { data, error } = await supabase.functions.invoke("search-rag", {
      body: { query, limit: 10 },
    });
    setSearching(false);
    if (error) return toast.error(error.message);
    setResults(data?.results ?? []);
    setSearchTokens(data?.tokens ?? []);
  };

  const handleSaveProfile = async () => {
    if (!profile || !user) return;
    setSaving(true);
    const standardKeys: (keyof ProfileRow)[] = [
      "first_name", "last_name", "email", "phone",
      "address", "city", "postal_code", "country",
      "company", "job_title", "siret", "tva_number", "iban",
      "company_legal_rep", "company_address", "company_email", "company_phone", "company_website",
    ];
    const now = new Date().toISOString();
    const stamps = { ...(profile.field_updated_at ?? {}) };
    const patch: Record<string, unknown> = { user_id: user.id };
    for (const k of standardKeys) {
      const newVal = (profile[k] as string | null) ?? null;
      const oldVal = (savedProfile?.[k] as string | null) ?? null;
      patch[k as string] = newVal;
      if (newVal !== oldVal) stamps[k as string] = now;
    }
    patch.field_updated_at = stamps;
    const { error } = await supabase.from("user_profiles").upsert(patch as never);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const next = { ...profile, field_updated_at: stamps };
    setProfile(next);
    setSavedProfile(next);
    toast.success("Profil enregistré");
  };

  const addCustomField = async () => {
    if (!profile || !user || !customKey.trim()) return;
    const custom = { ...profile.custom_fields, [customKey.trim()]: customValue };
    const stamps = { ...profile.field_updated_at, [`custom.${customKey.trim()}`]: new Date().toISOString() };
    setProfile({ ...profile, custom_fields: custom, field_updated_at: stamps });
    await supabase.from("user_profiles").upsert({
      user_id: user.id,
      custom_fields: custom,
      field_updated_at: stamps,
    } as never);
    setCustomKey(""); setCustomValue("");
  };

  const removeCustomField = async (k: string) => {
    if (!profile || !user) return;
    const custom = { ...profile.custom_fields };
    delete custom[k];
    setProfile({ ...profile, custom_fields: custom });
    await supabase.from("user_profiles").upsert({
      user_id: user.id, custom_fields: custom,
    } as never);
  };

  const handleEnrich = async () => {
    setEnriching(true);
    const { data, error } = await supabase.functions.invoke("enrich-profile", { body: {} });
    setEnriching(false);
    if (error) return toast.error(error.message);
    const detected = data?.detected ?? {};
    const keys = Object.keys(detected).filter((k) => detected[k]);
    if (!keys.length) return toast.info("Aucun nouveau champ détecté");
    if (!user || !profile) return;
    const stamps = { ...profile.field_updated_at };
    const patch: Record<string, unknown> = { user_id: user.id };
    for (const k of keys) {
      patch[k] = detected[k];
      stamps[k] = new Date().toISOString();
    }
    patch.field_updated_at = stamps;
    await supabase.from("user_profiles").upsert(patch as never);
    toast.success(`${keys.length} champ(s) enrichi(s)`);
    loadProfile();
  };

  const coverage = useMemo(() => {
    return COVERAGE_CATEGORIES.map((cat) => {
      const filled = cat.fields.filter((f) => {
        const v = profile?.[f as keyof ProfileRow];
        return typeof v === "string" && v.trim().length > 0;
      }).length;
      const ratio = cat.fields.length ? filled / cat.fields.length : 0;
      return { ...cat, filled, total: cat.fields.length, ratio };
    });
  }, [profile]);

  const customCoverage = Object.keys(profile?.custom_fields ?? {}).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Base de connaissances"
        description="Sources utilisées par FillAI pour pré-remplir tes documents."
        actions={
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Ajouter une source
          </Button>
        }
      />

      {/* Section 1 — Sources */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Sources</h2>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
          </div>
        ) : sources.length === 0 ? (
          <Card><CardContent className="p-10 text-center text-sm text-muted-foreground">
            Aucune source pour le moment. Clique sur « Ajouter une source » pour téléverser un document.
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sources.map((s) => (
              <Card key={s.id} className="group transition-shadow hover:shadow-glow">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <CardTitle className="truncate text-base">{s.name}</CardTitle>
                    </div>
                    <Button
                      size="icon" variant="ghost"
                      className="h-7 w-7 opacity-0 transition group-hover:opacity-100"
                      onClick={() => handleDelete(s.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="uppercase">{s.source_type}</Badge>
                    {s.status === "ready" && (
                      <Badge className="bg-green-500/15 text-green-500 hover:bg-green-500/20">
                        <CheckCircle2 className="mr-1 h-3 w-3" />Prêt
                      </Badge>
                    )}
                    {s.status === "indexing" && (
                      <Badge className="bg-accent/20 text-accent-foreground">
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />Indexation
                      </Badge>
                    )}
                    {s.status === "error" && (
                      <Badge variant="destructive">
                        <AlertCircle className="mr-1 h-3 w-3" />Erreur
                      </Badge>
                    )}
                    {s.tags.map((t) => (
                      <Badge key={t} variant="outline" className="text-xs">{t}</Badge>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{s.chunks_count} segments</span>
                    <span>{formatDistanceToNow(new Date(s.updated_at), { addSuffix: true, locale: fr })}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Section 2 — Search */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Test de recherche</h2>
        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Recherche dans ta base de connaissances…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
              </div>
              <Button onClick={handleSearch} disabled={searching || !query.trim()}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : "Rechercher"}
              </Button>
            </div>

            {results.length === 0 && !searching && (
              <p className="text-sm text-muted-foreground">
                Lance une requête pour voir les meilleurs extraits.
              </p>
            )}

            <div className="space-y-2">
              {results.map((r) => (
                <Card key={r.id} className="border-border/60">
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">{r.source_name}</span>
                      <Badge variant="secondary">{(r.similarity * 100).toFixed(0)}%</Badge>
                    </div>
                    <p className="text-sm leading-relaxed">
                      {highlight(r.content.slice(0, 400), searchTokens)}
                      {r.content.length > 400 && "…"}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section 3 — Profil personnel */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Profil personnel</h2>
          <Button variant="outline" onClick={handleEnrich} disabled={enriching}>
            {enriching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
            Détecter depuis les documents
          </Button>
        </div>

        <Card>
          <CardContent className="space-y-6 pt-6">
            {PERSONAL_GROUPS.map((group) => (
              <div key={group.label} className="space-y-3">
                <h3 className="text-sm font-semibold text-muted-foreground">{group.label}</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {group.fields.map((f) => {
                    const stamp = profile?.field_updated_at?.[f.key as string];
                    return (
                      <div key={f.key as string} className="space-y-1">
                        <Label>{f.label}</Label>
                        <Input
                          value={(profile?.[f.key] as string) ?? ""}
                          onChange={(e) => setProfile((p) => p ? { ...p, [f.key]: e.target.value } : p)}
                        />
                        {stamp && (
                          <p className="text-[10px] text-muted-foreground">
                            mis à jour {formatDistanceToNow(new Date(stamp), { addSuffix: true, locale: fr })}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Section 3b — Profil entreprise */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Profil entreprise</h2>
        <p className="text-sm text-muted-foreground">
          Utilisé pour pré-remplir les champs liés à l'entreprise (ex. nom de société, SIRET, adresse pro).
        </p>
        <Card>
          <CardContent className="space-y-6 pt-6">
            {COMPANY_GROUPS.map((group) => (
              <div key={group.label} className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  {group.fields.map((f) => {
                    const stamp = profile?.field_updated_at?.[f.key as string];
                    return (
                      <div key={f.key as string} className="space-y-1">
                        <Label>{f.label}</Label>
                        <Input
                          value={(profile?.[f.key] as string) ?? ""}
                          onChange={(e) => setProfile((p) => p ? { ...p, [f.key]: e.target.value } : p)}
                        />
                        {stamp && (
                          <p className="text-[10px] text-muted-foreground">
                            mis à jour {formatDistanceToNow(new Date(stamp), { addSuffix: true, locale: fr })}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Section 3c — Champs personnalisés */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Champs personnalisés</h2>
        <Card>
          <CardContent className="space-y-6 pt-6">
            {/* moved below */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-muted-foreground">Champs personnalisés</h3>
              <div className="space-y-2">
                {Object.entries(profile?.custom_fields ?? {}).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2">
                    <Input value={k} disabled className="max-w-[200px]" />
                    <Input
                      value={v}
                      onChange={(e) => setProfile((p) => p ? {
                        ...p, custom_fields: { ...p.custom_fields, [k]: e.target.value }
                      } : p)}
                      onBlur={async (e) => {
                        if (!user || !profile) return;
                        const custom = { ...profile.custom_fields, [k]: e.target.value };
                        await supabase.from("user_profiles").upsert({
                          user_id: user.id, custom_fields: custom,
                        } as never);
                      }}
                    />
                    <Button size="icon" variant="ghost" onClick={() => removeCustomField(k)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <Input placeholder="Clé" value={customKey} onChange={(e) => setCustomKey(e.target.value)} className="max-w-[200px]" />
                  <Input placeholder="Valeur" value={customValue} onChange={(e) => setCustomValue(e.target.value)} />
                  <Button variant="outline" onClick={addCustomField}>
                    <Plus className="mr-1 h-4 w-4" />Ajouter
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-border/60 pt-4">
              <Button onClick={handleSaveProfile} disabled={saving || !profile}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Enregistrer le profil
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Section 4 — Coverage */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Couverture</h2>
        <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
          {coverage.map((c) => {
            const color = c.ratio >= 0.75 ? "text-green-500" :
                          c.ratio >= 0.4 ? "text-accent" : "text-destructive";
            const bar = c.ratio >= 0.75 ? "bg-green-500" :
                        c.ratio >= 0.4 ? "bg-accent" : "bg-destructive";
            return (
              <Card key={c.key}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{c.label}</span>
                    <span className={`text-xs font-semibold ${color}`}>
                      {c.filled}/{c.total}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className={`h-full ${bar} transition-all`} style={{ width: `${c.ratio * 100}%` }} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
          <Card>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Personnalisé</span>
                <span className={`text-xs font-semibold ${customCoverage > 0 ? "text-green-500" : "text-muted-foreground"}`}>
                  {customCoverage}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className={`h-full ${customCoverage > 0 ? "bg-green-500" : "bg-muted"} transition-all`}
                  style={{ width: `${Math.min(customCoverage * 25, 100)}%` }} />
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Add source modal */}
      <Dialog open={addOpen} onOpenChange={(o) => { setAddOpen(o); if (!o) resetAddForm(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter une source de connaissances</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div
              {...getRootProps()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
                isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
              }`}
            >
              <input {...getInputProps()} />
              <UploadIcon className="mb-2 h-8 w-8 text-muted-foreground" />
              {file ? (
                <div className="text-sm">
                  <p className="font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
              ) : (
                <>
                  <p className="text-sm font-medium">Dépose un fichier ou clique pour parcourir</p>
                  <p className="text-xs text-muted-foreground">PDF, Word, Excel, TXT, JSON, CSV — 20 Mo max</p>
                </>
              )}
            </div>

            <div className="space-y-2">
              <Label>Nom de la source</Label>
              <Input value={sourceName} onChange={(e) => setSourceName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Tags (séparés par des virgules)</Label>
              <Input
                placeholder="factures, contrats, 2025"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>
            {uploading && (
              <div className="space-y-1">
                <Progress value={uploadPct} />
                <p className="text-xs text-muted-foreground">Téléversement…</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Annuler</Button>
            <Button onClick={handleAddSource} disabled={!file || !sourceName.trim() || uploading}>
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Ajouter la source
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
