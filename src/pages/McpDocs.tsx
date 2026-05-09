import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const ENDPOINT = "https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp";

const TOOLS = [
  { name: "list_documents", desc: "Lister tes documents." },
  { name: "analyze_document", desc: "Détecter les champs remplissables d'un PDF/Word." },
  { name: "fill_document", desc: "Remplir automatiquement un document avec ton profil + la mémoire RAG." },
  { name: "search_rag", desc: "Rechercher dans la base de connaissances RAG." },
  { name: "create_signature_request", desc: "Envoyer une demande de signature électronique." },
  { name: "create_and_send_contract", desc: "Générer un contrat depuis un prompt et l'envoyer pour signature en un seul appel." },
  { name: "send_email", desc: "Envoyer le document rempli par e-mail." },
];

const CONFIG_JSON = `{
  "mcpServers": {
    "fillai": {
      "url": "${ENDPOINT}",
      "headers": { "Authorization": "Bearer YOUR_FAI_TOKEN" }
    }
  }
}`;

export default function McpDocs() {
  useEffect(() => {
    document.title = "Serveur MCP — FillAI";
    const meta = document.querySelector('meta[name="description"]') ?? (() => {
      const m = document.createElement("meta"); m.setAttribute("name", "description"); document.head.appendChild(m); return m;
    })();
    meta.setAttribute("content", "Connecte FillAI à Claude Desktop, Cursor et ChatGPT via le Model Context Protocol.");
  }, []);

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success("Copié"); };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto flex items-center justify-between p-4">
          <Link to="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Retour à FillAI
          </Link>
          <Link to="/workspace"><Button size="sm">Générer un jeton</Button></Link>
        </div>
      </header>

      <main className="container mx-auto max-w-3xl space-y-8 px-4 py-12">
        <div className="space-y-3">
          <h1 className="text-4xl font-bold tracking-tight">Serveur MCP</h1>
          <p className="text-lg text-muted-foreground">
            Connecte FillAI à des agents IA qui parlent le Model Context Protocol — Claude Desktop, Cursor, ChatGPT Agents et plus encore.
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">1. Endpoint</h2>
            <div className="flex gap-2">
              <code className="flex-1 rounded-md bg-muted px-3 py-2 text-sm font-mono break-all">{ENDPOINT}</code>
              <Button variant="outline" size="icon" onClick={() => copy(ENDPOINT)}><Copy className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">2. Générer un jeton</h2>
            <p className="text-sm text-muted-foreground">
              Va dans <Link to="/workspace" className="underline">Paramètres de l'espace → Accès MCP</Link> et clique sur « Générer un jeton ».
              Copie la valeur <code>fai_…</code> (affichée une seule fois).
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">3. Configurer ton agent</h2>
            <p className="text-sm text-muted-foreground">
              Ajoute ceci à <code>claude_desktop_config.json</code> (ou à la config MCP de ton agent), en remplaçant <code>YOUR_FAI_TOKEN</code>.
            </p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-md bg-muted p-4 text-xs font-mono">{CONFIG_JSON}</pre>
              <Button variant="outline" size="icon" className="absolute right-2 top-2" onClick={() => copy(CONFIG_JSON)}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">Outils disponibles</h2>
            <ul className="space-y-2 text-sm">
              {TOOLS.map((t) => (
                <li key={t.name} className="flex gap-3">
                  <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs h-fit">{t.name}</code>
                  <span className="text-muted-foreground">{t.desc}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Conforme au MCP Streamable HTTP. Besoin d'aide ? <a href="mailto:support@braindcode.com" className="underline">Contacte-nous</a>.
        </p>
      </main>
    </div>
  );
}
