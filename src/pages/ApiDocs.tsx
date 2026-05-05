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
    title: "Analyze document",
    description:
      "Detect fillable fields in a PDF or DOCX. Tries native AcroForm extraction first, then falls back to vision-based detection.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "ID of an uploaded document owned by the caller." },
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
    title: "Fill document",
    description:
      "Fill a PDF using the provided field values. Uses AcroForm fields when present, otherwise overlays text at detected coordinates. Returns a signed URL valid for 1 hour.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "Document to fill." },
      { name: "field_values", type: "object", required: true, desc: "Map of field name → value (string)." },
      { name: "flatten", type: "boolean", required: false, desc: "Flatten the form after filling. Default true." },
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
    title: "Search RAG sources",
    description:
      "Semantic search over your indexed RAG sources (workspace + personal). Returns ranked chunks with similarity scores.",
    body: [
      { name: "query", type: "string", required: true, desc: "Natural-language query." },
      { name: "limit", type: "number", required: false, desc: "Max results (default 5)." },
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
    title: "Create signature request",
    description:
      "Send a signature request to one or more recipients. Each signer receives a unique signing URL valid for 30 days.",
    body: [
      { name: "document_id", type: "uuid", required: true, desc: "Document to be signed." },
      { name: "signers", type: "array", required: true, desc: "List of { name, email, message? }." },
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
  { code: 400, name: "Bad Request", meaning: "Missing or invalid body parameters." },
  { code: 401, name: "Unauthorized", meaning: "Missing or invalid Bearer JWT." },
  { code: 403, name: "Forbidden", meaning: "Authenticated but lacks permission for the resource." },
  { code: 404, name: "Not Found", meaning: "Resource does not exist or is owned by another user." },
  { code: 413, name: "Payload Too Large", meaning: "File or body exceeds the 20MB limit." },
  { code: 415, name: "Unsupported Media Type", meaning: "File format not supported (e.g. DOCX in fill-document)." },
  { code: 429, name: "Too Many Requests", meaning: "Rate limit exceeded (100 req/min, 10 fills/h)." },
  { code: 500, name: "Server Error", meaning: "Unexpected error. Retry, then check logs." },
];

const SECTIONS = [
  { id: "auth", label: "Authentication" },
  { id: "endpoints", label: "Endpoints", children: ENDPOINTS.map((e) => ({ id: e.id, label: e.title })) },
  { id: "errors", label: "Errors" },
  { id: "sdk", label: "TypeScript SDK" },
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
    document.title = "FillAI API Documentation";
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "description");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", "REST API reference for FillAI: analyze, fill, search and sign documents.");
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
          <span className="text-sm text-muted-foreground">API Reference</span>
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
            <h1 className="text-3xl font-bold mb-2">FillAI API</h1>
            <p className="text-muted-foreground">
              Programmatic access to document analysis, filling, search and signature flows. All requests are
              authenticated and scoped to the calling user's workspace.
            </p>
            <div className="mt-4 text-sm">
              <span className="text-muted-foreground">Base URL:</span>{" "}
              <code className="bg-muted px-2 py-0.5 rounded">{baseUrl}</code>
            </div>
          </section>

          <section id="auth">
            <h2 className="text-2xl font-semibold mb-3">Authentication</h2>
            <p className="text-muted-foreground mb-4">
              Every request requires a valid Supabase user JWT in the <code>Authorization</code> header
              and the publishable anon key in <code>apikey</code>.
            </p>
            <div className="grid lg:grid-cols-2 gap-4">
              <div>
                <h3 className="font-medium mb-2">Required headers</h3>
                <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
{`Authorization: Bearer <user_jwt>
apikey: ${ANON}
Content-Type: application/json`}
                </pre>
              </div>
              <div>
                <h3 className="font-medium mb-2">Get the user JWT (browser)</h3>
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

                  <h4 className="text-sm font-medium mb-2">Body parameters</h4>
                  <table className="w-full text-sm border border-border rounded">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="text-left p-2 font-medium">Name</th>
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

                  <h4 className="text-sm font-medium mt-4 mb-2">Response</h4>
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
            <h2 className="text-2xl font-semibold mb-3">Error codes</h2>
            <table className="w-full text-sm border border-border rounded">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left p-2 font-medium">Code</th>
                  <th className="text-left p-2 font-medium">Name</th>
                  <th className="text-left p-2 font-medium">Meaning</th>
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
            <h2 className="text-2xl font-semibold mb-3">TypeScript SDK</h2>
            <p className="text-muted-foreground mb-4">
              A typed SDK is planned. The intended usage will look like this:
            </p>
            <pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
{`import { FillAI } from "@braindcode/fillai-sdk";

const client = new FillAI({ apiKey: "your-user-jwt" });

const analysis = await client.analyze({ documentId: "<uuid>" });
const filled   = await client.fill({ documentId: analysis.id, values: { full_name: "Jane" } });
const matches  = await client.searchRag({ query: "company SIRET" });`}
            </pre>
            <p className="text-muted-foreground text-sm mt-3">
              Until the SDK is published, use <code>supabase.functions.invoke()</code> from the JS examples above.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
