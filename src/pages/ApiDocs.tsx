import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

type Lang = "curl" | "js" | "python";

const PROJECT_REF = (import.meta.env.VITE_SUPABASE_PROJECT_ID as string | undefined) ?? "<project>";
const ANON = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "<SUPABASE_ANON_KEY>";
const BASE = `https://${PROJECT_REF}.functions.supabase.co`;

interface Endpoint {
  id: string;
  method: "POST";
  path: string;
  title: string;
  description: string;
  body: { name: string; type: string; required: boolean; desc: string }[];
  response: string;
  examples: Record<Lang, string>;
}

const ENDPOINTS: Endpoint[] = [
  {
    id: "analyze-document",
    method: "POST",
    path: "/analyze-document",
    title: "Analyser un document",
    description:
      "Détecte les champs remplissables d'un PDF ou DOCX. Tente d'abord l'extraction native AcroForm, puis bascule sur la détection visuelle.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "ID d'un document téléversé appartenant à l'appelant." },
    ],
    response: `{
  "fields": [{ "name": "string", "type": "text|checkbox|date|signature", "page": 1,
               "bbox": { "x": 0.12, "y": 0.34, "w": 0.2, "h": 0.03 }, "confidence": 0.9 }],
  "method": "acroform" | "vision",
  "page_count": 3
}`,
    examples: {
      curl: `curl -X POST "${BASE}/analyze-document" \\
  -H "Authorization: Bearer $USER_JWT" \\
  -H "apikey: ${ANON}" \\
  -H "Content-Type: application/json" \\
  -d '{"document_id":"<uuid>"}'`,
      js: `import { supabase } from "@/integrations/supabase/client";

const { data, error } = await supabase.functions.invoke("analyze-document", {
  body: { document_id: "<uuid>" },
});`,
      python: `import requests, os
r = requests.post(
  "${BASE}/analyze-document",
  headers={
    "Authorization": f"Bearer {os.environ['USER_JWT']}",
    "apikey": "${ANON}",
  },
  json={"document_id": "<uuid>"},
)
print(r.json())`,
    },
  },
  {
    id: "fill-document",
    method: "POST",
    path: "/fill-document",
    title: "Remplir un document",
    description:
      "Remplit un PDF avec les valeurs de champs fournies. Utilise les champs AcroForm s'ils existent, sinon superpose le texte aux coordonnées détectées. Renvoie une URL signée valable 1 heure.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "Document à remplir." },
      { name: "field_values", type: "object", required: true, desc: "Map nom du champ → valeur (chaîne)." },
      { name: "flatten", type: "boolean", required: false, desc: "Aplatir le formulaire après remplissage. Défaut : true." },
    ],
    response: `{
  "filled_url": "https://...signed.pdf",
  "file_path": "filled/<id>.pdf",
  "fields_filled": 12,
  "method": "acroform" | "overlay"
}`,
    examples: {
      curl: `curl -X POST "${BASE}/fill-document" \\
  -H "Authorization: Bearer $USER_JWT" \\
  -H "apikey: ${ANON}" \\
  -H "Content-Type: application/json" \\
  -d '{"document_id":"<uuid>","field_values":{"full_name":"Jane Doe","email":"jane@example.com"}}'`,
      js: `const { data, error } = await supabase.functions.invoke("fill-document", {
  body: {
    document_id: "<uuid>",
    field_values: { full_name: "Jane Doe", email: "jane@example.com" },
  },
});`,
      python: `requests.post(
  "${BASE}/fill-document",
  headers={"Authorization": f"Bearer {USER_JWT}", "apikey": "${ANON}"},
  json={"document_id": "<uuid>", "field_values": {"full_name": "Jane Doe"}},
)`,
    },
  },
  {
    id: "search-rag",
    method: "POST",
    path: "/search-rag",
    title: "Rechercher dans les sources RAG",
    description:
      "Recherche sémantique dans tes sources RAG indexées (espace + personnel). Renvoie des fragments classés par score de similarité.",
    body: [
      { name: "query", type: "string", required: true, desc: "Requête en langage naturel." },
      { name: "limit", type: "number", required: false, desc: "Nombre max de résultats (défaut 5)." },
    ],
    response: `{
  "results": [
    { "text": "...", "source": "company_profile.pdf", "score": 0.87, "type": "workspace" }
  ]
}`,
    examples: {
      curl: `curl -X POST "${BASE}/search-rag" \\
  -H "Authorization: Bearer $USER_JWT" \\
  -H "apikey: ${ANON}" \\
  -H "Content-Type: application/json" \\
  -d '{"query":"company SIRET","limit":5}'`,
      js: `const { data } = await supabase.functions.invoke("search-rag", {
  body: { query: "company SIRET", limit: 5 },
});`,
      python: `requests.post("${BASE}/search-rag",
  headers={"Authorization": f"Bearer {USER_JWT}", "apikey": "${ANON}"},
  json={"query": "company SIRET", "limit": 5})`,
    },
  },
  {
    id: "create-signature-request",
    method: "POST",
    path: "/create-signature-request",
    title: "Créer une demande de signature",
    description:
      "Envoie une demande de signature à un ou plusieurs destinataires. Chaque signataire reçoit une URL de signature unique valable 30 jours.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "Document à signer." },
      { name: "signers", type: "array", required: true, desc: "Liste de { name, email, message? }." },
    ],
    response: `{
  "requests": [
    { "token": "abc...", "signing_url": "https://app/sign/abc...", "expires_at": "2026-06-04T..." }
  ]
}`,
    examples: {
      curl: `curl -X POST "${BASE}/create-signature-request" \\
  -H "Authorization: Bearer $USER_JWT" \\
  -H "apikey: ${ANON}" \\
  -H "Content-Type: application/json" \\
  -d '{"document_id":"<uuid>","signers":[{"name":"Jane","email":"jane@example.com"}]}'`,
      js: `await supabase.functions.invoke("create-signature-request", {
  body: {
    document_id: "<uuid>",
    signers: [{ name: "Jane", email: "jane@example.com", message: "Please sign" }],
  },
});`,
      python: `requests.post("${BASE}/create-signature-request",
  headers={"Authorization": f"Bearer {USER_JWT}", "apikey": "${ANON}"},
  json={"document_id": "<uuid>", "signers": [{"name": "Jane", "email": "jane@example.com"}]})`,
    },
  },
];

const ERRORS: { code: number; name: string; meaning: string }[] = [
  { code: 400, name: "Bad Request", meaning: "Paramètres du body manquants ou invalides." },
  { code: 401, name: "Unauthorized", meaning: "JWT Bearer manquant ou invalide." },
  { code: 403, name: "Forbidden", meaning: "Authentifié mais sans permission sur la ressource." },
  { code: 404, name: "Not Found", meaning: "La ressource n'existe pas ou appartient à un autre utilisateur." },
  { code: 413, name: "Payload Too Large", meaning: "Le fichier ou le body dépasse la limite de 20 Mo." },
  { code: 415, name: "Unsupported Media Type", meaning: "Format de fichier non pris en charge (ex. DOCX dans fill-document)." },
  { code: 429, name: "Too Many Requests", meaning: "Limite de débit dépassée (100 req/min, 10 fills/h)." },
  { code: 500, name: "Server Error", meaning: "Erreur inattendue. Réessaie, puis consulte les logs." },
];

const SECTIONS = [
  { id: "auth", label: "Authentification" },
  { id: "endpoints", label: "Endpoints", children: ENDPOINTS.map((e) => ({ id: e.id, label: e.title })) },
  { id: "errors", label: "Erreurs" },
  { id: "sdk", label: "SDK TypeScript" },
];

function CodeTabs({ examples }: { examples: Record<Lang, string> }) {
  return (
    <Tabs defaultValue="curl" className="w-full">
      <TabsList className="grid grid-cols-3 w-full">
        <TabsTrigger value="curl">curl</TabsTrigger>
        <TabsTrigger value="js">JavaScript</TabsTrigger>
        <TabsTrigger value="python">Python</TabsTrigger>
      </TabsList>
      {(["curl", "js", "python"] as Lang[]).map((l) => (
        <TabsContent key={l} value={l}>
          <pre className="text-xs bg-muted text-foreground p-3 rounded-md overflow-x-auto leading-relaxed">
            <code>{examples[l]}</code>
          </pre>
        </TabsContent>
      ))}
    </Tabs>
  );
}

export default function ApiDocs() {
  const [active, setActive] = useState<string>("auth");

  useEffect(() => {
    document.title = "Documentation API FillAI";
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", "Référence de l'API REST de FillAI : analyser, remplir, rechercher et signer des documents.");
  }, []);

  useEffect(() => {
    const ids = ["auth", ...ENDPOINTS.map((e) => e.id), "errors", "sdk"];
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); });
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    ids.forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, []);

  const baseUrl = useMemo(() => BASE, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border sticky top-0 bg-background/80 backdrop-blur z-10">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
          <Link to="/" className="font-semibold">FillAI</Link>
          <span className="text-sm text-muted-foreground">Référence API</span>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 grid grid-cols-12 gap-8 py-8">
        {/* Sidebar */}
        <aside className="col-span-12 md:col-span-3 lg:col-span-2 hidden md:block">
          <nav className="sticky top-20 text-sm space-y-4">
            {SECTIONS.map((s) => (
              <div key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={`block py-1 font-medium ${active === s.id ? "text-primary" : "text-foreground"}`}
                >
                  {s.label}
                </a>
                {s.children && (
                  <ul className="pl-3 mt-1 space-y-1">
                    {s.children.map((c) => (
                      <li key={c.id}>
                        <a
                          href={`#${c.id}`}
                          className={`block py-0.5 ${active === c.id ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
                        >
                          {c.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </nav>
        </aside>

        {/* Content */}
        <main className="col-span-12 md:col-span-9 lg:col-span-10 space-y-16">
          <section>
            <h1 className="text-3xl font-bold mb-2">API FillAI</h1>
            <p className="text-muted-foreground">
              Accès programmatique à l'analyse, au remplissage, à la recherche et aux flux de signature de documents.
              Toutes les requêtes sont authentifiées et limitées à l'espace de travail de l'utilisateur appelant.
            </p>
            <div className="mt-4 text-sm">
              <span className="text-muted-foreground">URL de base :</span>{" "}
              <code className="bg-muted px-2 py-0.5 rounded">{baseUrl}</code>
            </div>
          </section>

          <section id="auth">
            <h2 className="text-2xl font-semibold mb-3">Authentification</h2>
            <p className="text-muted-foreground mb-4">
              Chaque requête nécessite un JWT utilisateur Supabase valide dans l'en-tête <code>Authorization</code>
              et la clé publishable anon dans <code>apikey</code>.
            </p>
            <div className="grid lg:grid-cols-2 gap-4">
              <div>
                <h3 className="font-medium mb-2">En-têtes requis</h3>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
{`Authorization: Bearer <user_jwt>
apikey: ${ANON}
Content-Type: application/json`}
                </pre>
              </div>
              <div>
                <h3 className="font-medium mb-2">Récupérer le JWT utilisateur (navigateur)</h3>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
{`const { data } = await supabase.auth.getSession();
const jwt = data.session?.access_token;`}
                </pre>
              </div>
            </div>
          </section>

          <section id="endpoints" className="space-y-12">
            <h2 className="text-2xl font-semibold">Endpoints</h2>
            {ENDPOINTS.map((ep) => (
              <article key={ep.id} id={ep.id} className="grid lg:grid-cols-2 gap-6 scroll-mt-24">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Badge>{ep.method}</Badge>
                    <code className="text-sm bg-muted px-2 py-0.5 rounded">{ep.path}</code>
                  </div>
                  <h3 className="text-xl font-semibold mb-2">{ep.title}</h3>
                  <p className="text-muted-foreground text-sm mb-4">{ep.description}</p>

                  <h4 className="text-sm font-medium mb-2">Paramètres du body</h4>
                  <table className="w-full text-sm border border-border rounded">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="text-left p-2 font-medium">Nom</th>
                        <th className="text-left p-2 font-medium">Type</th>
                        <th className="text-left p-2 font-medium">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ep.body.map((p) => (
                        <tr key={p.name} className="border-t border-border">
                          <td className="p-2 font-mono">
                            {p.name}
                            {p.required && <span className="text-destructive ml-1">*</span>}
                          </td>
                          <td className="p-2 text-muted-foreground">{p.type}</td>
                          <td className="p-2 text-muted-foreground">{p.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <h4 className="text-sm font-medium mt-4 mb-2">Réponse</h4>
                  <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
                    <code>{ep.response}</code>
                  </pre>
                </div>

                <div>
                  <CodeTabs examples={ep.examples} />
                </div>
              </article>
            ))}
          </section>

          <section id="errors">
            <h2 className="text-2xl font-semibold mb-3">Codes d'erreur</h2>
            <table className="w-full text-sm border border-border rounded">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left p-2 font-medium">Code</th>
                  <th className="text-left p-2 font-medium">Nom</th>
                  <th className="text-left p-2 font-medium">Signification</th>
                </tr>
              </thead>
              <tbody>
                {ERRORS.map((e) => (
                  <tr key={e.code} className="border-t border-border">
                    <td className="p-2 font-mono">{e.code}</td>
                    <td className="p-2">{e.name}</td>
                    <td className="p-2 text-muted-foreground">{e.meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section id="sdk">
            <h2 className="text-2xl font-semibold mb-3">SDK TypeScript</h2>
            <p className="text-muted-foreground mb-4">
              Un SDK typé est prévu. Voici à quoi ressemblera son utilisation :
            </p>
            <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
{`import { FillAI } from "@braindcode/fillai-sdk";

const client = new FillAI({ apiKey: "your-user-jwt" });

const analysis = await client.analyze({ documentId: "<uuid>" });
const filled   = await client.fill({ documentId: analysis.id, values: { full_name: "Jane" } });
const matches  = await client.searchRag({ query: "company SIRET" });`}
            </pre>
            <p className="text-muted-foreground text-sm mt-3">
              En attendant la publication du SDK, utilise <code>supabase.functions.invoke()</code> avec les exemples JS ci-dessus.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
